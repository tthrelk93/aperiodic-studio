import earcut from "earcut";
import { bounds, polygonArea, polygonCentroid } from "./math";
import { sampleField } from "./depth";
import type { GeometryTile, Point, RasterMask, RGBA, SamplingMode, SourceImage, TilePolygon } from "./types";

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function srgbToLinear(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const clamped = clamp(value, 0, 1);
  const normalized = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(normalized * 255);
}

function pixel(image: SourceImage, x: number, y: number): [number, number, number, number] {
  const px = clamp(x, 0, image.width - 1);
  const py = clamp(y, 0, image.height - 1);
  const index = (py * image.width + px) * 4;
  const alpha = image.data[index + 3] / 255;
  return [
    srgbToLinear(image.data[index]) * alpha,
    srgbToLinear(image.data[index + 1]) * alpha,
    srgbToLinear(image.data[index + 2]) * alpha,
    alpha
  ];
}

function bilinear(image: SourceImage, point: Point): [number, number, number, number] {
  // Artwork coordinates follow Canvas edges; raster samples live at half-pixel centers.
  const x = clamp(point.x - 0.5, 0, image.width - 1);
  const y = clamp(point.y - 0.5, 0, image.height - 1);
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(image.width - 1, x0 + 1);
  const y1 = Math.min(image.height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const samples = [pixel(image, x0, y0), pixel(image, x1, y0), pixel(image, x0, y1), pixel(image, x1, y1)];
  const weights = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
  return [0, 1, 2, 3].map((channel) =>
    samples.reduce((sum, sample, index) => sum + sample[channel] * weights[index], 0)
  ) as [number, number, number, number];
}

function finishColor(accumulator: [number, number, number, number], divisor = 1): RGBA {
  const alpha = accumulator[3] / divisor;
  if (alpha < 1e-6) return { r: 0, g: 0, b: 0, a: 0 };
  return {
    r: linearToSrgb(accumulator[0] / divisor / alpha),
    g: linearToSrgb(accumulator[1] / divisor / alpha),
    b: linearToSrgb(accumulator[2] / divisor / alpha),
    a: clamp(alpha, 0, 1)
  };
}

function halton(index: number, base: number): number {
  let fraction = 1;
  let result = 0;
  let value = index;
  while (value > 0) {
    fraction /= base;
    result += fraction * (value % base);
    value = Math.floor(value / base);
  }
  return result;
}

function maskAt(mask: RasterMask | undefined, image: SourceImage, point: Point): number {
  if (!mask) return 1;
  return sampleField(mask, (point.x / image.width) * (mask.width - 1), (point.y / image.height) * (mask.height - 1));
}

function visibleSample(image: SourceImage, vertices: Point[], mask: RasterMask | undefined): Point {
  const centroid = polygonCentroid(vertices);
  if (!mask || maskAt(mask, image, centroid) > 1 / 255) return centroid;
  const flattened = vertices.flatMap((point) => [point.x, point.y]);
  const indices = earcut(flattened);
  let best = centroid;
  let bestAlpha = 0;
  for (let index = 1; index <= 64; index += 1) {
    const triangleOffset = (index * 3) % Math.max(3, indices.length);
    const a = vertices[indices[triangleOffset - (triangleOffset % 3)] ?? 0];
    const b = vertices[indices[triangleOffset - (triangleOffset % 3) + 1] ?? 1 % vertices.length];
    const c = vertices[indices[triangleOffset - (triangleOffset % 3) + 2] ?? 2 % vertices.length];
    const root = Math.sqrt(halton(index, 2));
    const other = halton(index, 3);
    const point = {
      x: (1 - root) * a.x + root * (1 - other) * b.x + root * other * c.x,
      y: (1 - root) * a.y + root * (1 - other) * b.y + root * other * c.y
    };
    const alpha = maskAt(mask, image, point);
    if (alpha > bestAlpha) {
      best = point;
      bestAlpha = alpha;
    }
  }
  return best;
}

function averageColor(image: SourceImage, vertices: Point[], mask?: RasterMask): RGBA {
  const flattened = vertices.flatMap((point) => [point.x, point.y]);
  const indices = earcut(flattened);
  if (indices.length < 3) return finishColor(bilinear(image, polygonCentroid(vertices)));
  const triangles: Array<{ a: Point; b: Point; c: Point; area: number; cumulative: number }> = [];
  let totalArea = 0;
  for (let index = 0; index < indices.length; index += 3) {
    const a = vertices[indices[index]];
    const b = vertices[indices[index + 1]];
    const c = vertices[indices[index + 2]];
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2;
    totalArea += area;
    triangles.push({ a, b, c, area, cumulative: totalArea });
  }
  const sampleCount = clamp(Math.round(Math.sqrt(Math.abs(polygonArea(vertices))) * 1.25), 16, 64);
  const sum: [number, number, number, number] = [0, 0, 0, 0];
  let totalWeight = 0;
  for (let sampleIndex = 1; sampleIndex <= sampleCount; sampleIndex += 1) {
    const areaTarget = halton(sampleIndex, 5) * totalArea;
    const triangle = triangles.find((candidate) => areaTarget <= candidate.cumulative) ?? triangles[triangles.length - 1];
    const root = Math.sqrt(halton(sampleIndex, 2));
    const other = halton(sampleIndex, 3);
    const point = {
      x: (1 - root) * triangle.a.x + root * (1 - other) * triangle.b.x + root * other * triangle.c.x,
      y: (1 - root) * triangle.a.y + root * (1 - other) * triangle.b.y + root * other * triangle.c.y
    };
    const color = bilinear(image, point);
    const weight = maskAt(mask, image, point);
    totalWeight += weight;
    for (let channel = 0; channel < 4; channel += 1) sum[channel] += color[channel] * weight;
  }
  return totalWeight > 1e-6 ? finishColor(sum, totalWeight) : finishColor(bilinear(image, visibleSample(image, vertices, mask)));
}

function maskIntegral(mask: RasterMask): Uint32Array {
  const width = mask.width + 1;
  const integral = new Uint32Array(width * (mask.height + 1));
  for (let y = 0; y < mask.height; y += 1) {
    let row = 0;
    for (let x = 0; x < mask.width; x += 1) {
      row += mask.alpha[y * mask.width + x] > 0 ? 1 : 0;
      integral[(y + 1) * width + x + 1] = integral[y * width + x + 1] + row;
    }
  }
  return integral;
}

function hasMaskCoverage(tile: GeometryTile, image: SourceImage, mask: RasterMask, integral: Uint32Array): boolean {
  const tileBounds = bounds(tile.vertices);
  const x0 = Math.max(0, Math.floor((tileBounds.minX / image.width) * (mask.width - 1)));
  const y0 = Math.max(0, Math.floor((tileBounds.minY / image.height) * (mask.height - 1)));
  const x1 = Math.min(mask.width - 1, Math.ceil((tileBounds.maxX / image.width) * (mask.width - 1)));
  const y1 = Math.min(mask.height - 1, Math.ceil((tileBounds.maxY / image.height) * (mask.height - 1)));
  const width = mask.width + 1;
  const sum = integral[(y1 + 1) * width + x1 + 1] - integral[y0 * width + x1 + 1] -
    integral[(y1 + 1) * width + x0] + integral[y0 * width + x0];
  return sum > 0;
}

export function colorizeTiles(
  tiles: GeometryTile[],
  image: SourceImage,
  mode: SamplingMode,
  mask?: RasterMask
): TilePolygon[] {
  const integral = mask ? maskIntegral(mask) : undefined;
  return tiles
    .filter((tile) => !mask || hasMaskCoverage(tile, image, mask, integral!))
    .map((tile) => ({
      ...tile,
      fill:
        mode === "center"
          ? finishColor(bilinear(image, visibleSample(image, tile.vertices, mask)))
          : averageColor(image, tile.vertices, mask)
    }));
}

export const colorInternals = { srgbToLinear, linearToSrgb, bilinear, averageColor, maskAt, visibleSample };
