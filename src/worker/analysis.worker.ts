/// <reference lib="webworker" />

import {
  RawImage,
  pipeline,
  type BackgroundRemovalPipeline,
  type DepthEstimationPipeline,
  type ProgressInfo
} from "@huggingface/transformers";
import { composeDepthAnalysis, normalizeDepth } from "../core/depth";
import type {
  AnalysisTask,
  AnalysisWorkerRequest,
  AnalysisWorkerResponse,
  DepthAnalysis,
  ScalarField,
  SourceImage
} from "../core/types";

const DEPTH_MODEL = "onnx-community/depth-anything-v2-small";
const DEPTH_REVISION = "4472b7362082ad9968fee890ca0f1e5aca36b93d";
const SUBJECT_MODEL = "onnx-community/ormbg-ONNX";
const SUBJECT_REVISION = "034e2d884afbab897e10e78fc5bb566b29533fd6";

let imageId = 0;
let sourceImage: SourceImage | undefined;
let rawImage: RawImage | undefined;
let rawDepth: ScalarField | undefined;
let rawSubject: ScalarField | undefined;
let mockAnalysis = false;
let depthEstimator: DepthEstimationPipeline | undefined;
let subjectEstimator: BackgroundRemovalPipeline | undefined;

function post(response: AnalysisWorkerResponse): void {
  self.postMessage(response);
}

function progressCallback(task: AnalysisTask, requestId: number, requestImageId: number) {
  return (info: ProgressInfo) => {
    if (requestImageId !== imageId) return;
    const percent = info.status === "progress" || info.status === "progress_total" ? info.progress : undefined;
    const status = info.status === "ready" ? "ready" : info.status === "progress" || info.status === "progress_total" ? "downloading" : "loading";
    post({
      type: "progress",
      imageId: requestImageId,
      requestId,
      task,
      percent,
      message: `${status === "ready" ? "Ready" : status === "downloading" ? "Downloading" : "Loading"} ${task} model${percent === undefined ? "" : ` · ${Math.round(percent)}%`}`
    });
  };
}

async function createPipeline<T extends "depth-estimation" | "background-removal">(
  task: T,
  model: string,
  revision: string,
  requestId: number,
  requestImageId: number
): Promise<T extends "depth-estimation" ? DepthEstimationPipeline : BackgroundRemovalPipeline> {
  const callback = progressCallback(task === "depth-estimation" ? "depth" : "subject", requestId, requestImageId);
  const gpu = (self.navigator as WorkerNavigator & {
    gpu?: { requestAdapter: () => Promise<unknown | null> };
  }).gpu;
  let supportsWebGpu = false;
  if (gpu) {
    try {
      const adapter = await Promise.race([
        gpu.requestAdapter(),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 2500))
      ]);
      supportsWebGpu = adapter !== null;
    } catch {
      supportsWebGpu = false;
    }
  }
  if (supportsWebGpu) {
    try {
      return await pipeline(task, model, {
        revision,
        dtype: "q8",
        device: "webgpu",
        progress_callback: callback
      }) as T extends "depth-estimation" ? DepthEstimationPipeline : BackgroundRemovalPipeline;
    } catch (error) {
      post({
        type: "progress",
        imageId: requestImageId,
        requestId,
        task: task === "depth-estimation" ? "depth" : "subject",
        message: `WebGPU was unavailable; retrying ${task === "depth-estimation" ? "depth" : "subject"} on the CPU.`
      });
    }
  }
  return await pipeline(task, model, {
    revision,
    dtype: "q8",
    device: "wasm",
    progress_callback: callback
  }) as T extends "depth-estimation" ? DepthEstimationPipeline : BackgroundRemovalPipeline;
}

async function ensureDepthEstimator(requestId: number, requestImageId: number): Promise<DepthEstimationPipeline> {
  depthEstimator ??= await createPipeline("depth-estimation", DEPTH_MODEL, DEPTH_REVISION, requestId, requestImageId);
  return depthEstimator;
}

async function ensureSubjectEstimator(requestId: number, requestImageId: number): Promise<BackgroundRemovalPipeline> {
  subjectEstimator ??= await createPipeline("background-removal", SUBJECT_MODEL, SUBJECT_REVISION, requestId, requestImageId);
  return subjectEstimator;
}

function subjectField(output: RawImage, width: number, height: number): ScalarField {
  const data = new Uint8ClampedArray(output.width * output.height);
  for (let index = 0; index < data.length; index += 1) {
    if (output.channels === 4) data[index] = output.data[index * 4 + 3];
    else if (output.channels === 1) data[index] = output.data[index];
    else {
      const offset = index * output.channels;
      data[index] = Math.round(
        output.data[offset] * 0.2126 + output.data[offset + 1] * 0.7152 + output.data[offset + 2] * 0.0722
      );
    }
  }
  const field = { width: output.width, height: output.height, data };
  if (output.width === width && output.height === height) return field;
  const resized = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(output.width - 1, Math.round((x / Math.max(1, width - 1)) * (output.width - 1)));
      const sourceY = Math.min(output.height - 1, Math.round((y / Math.max(1, height - 1)) * (output.height - 1)));
      resized[y * width + x] = data[sourceY * output.width + sourceX];
    }
  }
  return { width, height, data: resized };
}

function compose(request: Extract<AnalysisWorkerRequest, { type: "analyze-depth" | "analyze-subject" | "compose" }>): DepthAnalysis {
  if (!sourceImage || !rawDepth) throw new Error("Estimate depth before composing depth-aware tiles.");
  return composeDepthAnalysis(rawDepth, rawSubject, sourceImage, request.settings, request.strokes);
}

self.onmessage = async (event: MessageEvent<AnalysisWorkerRequest>) => {
  const request = event.data;
  if (request.type === "set-image") {
    imageId = request.imageId;
    sourceImage = request.image;
    rawImage = new RawImage(request.image.data, request.image.width, request.image.height, 4);
    mockAnalysis = request.mock === true;
    rawDepth = undefined;
    rawSubject = undefined;
    post({ type: "image-ready", imageId });
    return;
  }
  const startedAt = performance.now();
  try {
    if (!sourceImage || !rawImage || request.imageId !== imageId) throw new Error("The analysis image is no longer available.");
    const currentImage = sourceImage;
    if (request.type === "analyze-depth") {
      post({ type: "progress", imageId, requestId: request.requestId, task: "depth", message: "Estimating relative depth…" });
      if (mockAnalysis) {
        rawDepth = {
          width: currentImage.width,
          height: currentImage.height,
          data: Uint8ClampedArray.from({ length: currentImage.width * currentImage.height }, (_, index) =>
            Math.round((Math.floor(index / currentImage.width) / Math.max(1, currentImage.height - 1)) * 255)
          )
        };
      } else {
        const estimator = await ensureDepthEstimator(request.requestId, request.imageId);
        const output = await estimator(rawImage);
        if (request.imageId !== imageId) return;
        rawDepth = normalizeDepth(output.depth.data, output.depth.width, output.depth.height, true);
      }
    } else if (request.type === "analyze-subject") {
      if (!rawDepth) throw new Error("Estimate depth before detecting the main subject.");
      post({ type: "progress", imageId, requestId: request.requestId, task: "subject", message: "Detecting the main subject…" });
      if (mockAnalysis) {
        const subject = new Uint8ClampedArray(currentImage.width * currentImage.height);
        for (let y = 0; y < currentImage.height; y += 1) {
          for (let x = 0; x < currentImage.width; x += 1) {
            const dx = (x / currentImage.width - 0.5) / 0.2;
            const dy = (y / currentImage.height - 0.55) / 0.35;
            subject[y * currentImage.width + x] = dx * dx + dy * dy <= 1 ? 255 : 0;
          }
        }
        rawSubject = { width: currentImage.width, height: currentImage.height, data: subject };
      } else {
        const estimator = await ensureSubjectEstimator(request.requestId, request.imageId);
        const output = await estimator(rawImage);
        if (request.imageId !== imageId) return;
        rawSubject = subjectField(output, sourceImage.width, sourceImage.height);
      }
    }
    const analysis = compose(request);
    post({
      type: "result",
      imageId,
      requestId: request.requestId,
      completed: request.type === "analyze-depth" ? "depth" : request.type === "analyze-subject" ? "subject" : "compose",
      analysis,
      elapsedMs: performance.now() - startedAt
    });
  } catch (error) {
    post({
      type: "error",
      imageId,
      requestId: request.requestId,
      task: request.type === "analyze-subject" ? "subject" : request.type === "analyze-depth" ? "depth" : undefined,
      message: error instanceof Error ? error.message : "Image analysis failed."
    });
  }
};

export {};
