/// <reference lib="webworker" />

import { generateArtworks } from "../core/composition";
import type { RasterMask, SourceImage, WorkerRequest, WorkerResponse } from "../core/types";

let sourceImage: SourceImage | undefined;
let depthMasks: RasterMask[] = [];

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === "set-image") {
    sourceImage = request.image;
    depthMasks = [];
    self.postMessage({ type: "image-ready" } satisfies WorkerResponse);
    return;
  }
  if (request.type === "set-depth") {
    depthMasks = request.masks;
    self.postMessage({ type: "depth-ready" } satisfies WorkerResponse);
    return;
  }
  if (!sourceImage) {
    self.postMessage({ type: "error", requestId: request.requestId, message: "Choose an image first." } satisfies WorkerResponse);
    return;
  }
  const startedAt = performance.now();
  try {
    const artworks = generateArtworks(sourceImage, request.settings, depthMasks);
    self.postMessage({
      type: "result",
      requestId: request.requestId,
      artworks,
      masks: depthMasks,
      elapsedMs: performance.now() - startedAt
    } satisfies WorkerResponse);
  } catch (error) {
    self.postMessage({
      type: "error",
      requestId: request.requestId,
      message: error instanceof Error ? error.message : "The tiling could not be generated."
    } satisfies WorkerResponse);
  }
};

export {};
