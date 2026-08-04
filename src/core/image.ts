import type { SourceImage } from "./types";

const SUPPORTED_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const MAX_PIXELS = 25_000_000;

export interface DecodedUpload {
  image: SourceImage;
  analysisImage: SourceImage;
  previewUrl: string;
  originalWidth: number;
  originalHeight: number;
  wasDownsampled: boolean;
}

export async function decodeUpload(file: File): Promise<DecodedUpload> {
  if (!SUPPORTED_TYPES.has(file.type)) {
    throw new Error("Use a PNG, JPEG, WebP, GIF, or AVIF image. HEIC, TIFF, and RAW files are not supported yet.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser could not decode that image. Try exporting it as PNG or JPEG.");
  }
  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas rendering is unavailable in this browser.");
  context.drawImage(bitmap, 0, 0, width, height);
  const analysisScale = Math.min(1, 1024 / Math.max(width, height));
  const analysisWidth = Math.max(1, Math.round(width * analysisScale));
  const analysisHeight = Math.max(1, Math.round(height * analysisScale));
  const analysisCanvas = document.createElement("canvas");
  analysisCanvas.width = analysisWidth;
  analysisCanvas.height = analysisHeight;
  const analysisContext = analysisCanvas.getContext("2d", { willReadFrequently: true });
  if (!analysisContext) throw new Error("Canvas analysis is unavailable in this browser.");
  analysisContext.fillStyle = "rgb(128 128 128)";
  analysisContext.fillRect(0, 0, analysisWidth, analysisHeight);
  analysisContext.drawImage(bitmap, 0, 0, analysisWidth, analysisHeight);
  bitmap.close();
  const data = context.getImageData(0, 0, width, height).data;
  const analysisData = analysisContext.getImageData(0, 0, analysisWidth, analysisHeight).data;
  return {
    image: { width, height, data },
    analysisImage: { width: analysisWidth, height: analysisHeight, data: analysisData },
    previewUrl: URL.createObjectURL(file),
    originalWidth,
    originalHeight,
    wasDownsampled: scale < 1
  };
}

export function fileFromClipboard(items: DataTransferItemList): File | undefined {
  for (const item of Array.from(items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) return item.getAsFile() ?? undefined;
  }
  return undefined;
}
