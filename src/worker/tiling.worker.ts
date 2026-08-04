/// <reference lib="webworker" />

import { generateArtworks } from "../core/composition";
import type { SourceImage, WorkerRequest, WorkerResponse } from "../core/types";

let sourceImage: SourceImage | undefined;

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === "set-image") {
    sourceImage = request.image;
    self.postMessage({ type: "image-ready" } satisfies WorkerResponse);
    return;
  }
  if (!sourceImage) {
    self.postMessage({ type: "error", requestId: request.requestId, message: "Choose an image first." } satisfies WorkerResponse);
    return;
  }
  const startedAt = performance.now();
  try {
    const artworks = generateArtworks(sourceImage, request.settings);
    self.postMessage({
      type: "result",
      requestId: request.requestId,
      artworks,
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
