import earcut from "earcut";
import { polygonArea, polygonCentroid } from "./math";
import type { GeometryTile, Point, RGBA, SamplingMode, SourceImage, TilePolygon } from "./types";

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

function averageColor(image: SourceImage, vertices: Point[]): RGBA {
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
    for (let channel = 0; channel < 4; channel += 1) sum[channel] += color[channel];
  }
  return finishColor(sum, sampleCount);
}

export function colorizeTiles(tiles: GeometryTile[], image: SourceImage, mode: SamplingMode): TilePolygon[] {
  return tiles.map((tile) => ({
    ...tile,
    fill:
      mode === "center"
        ? finishColor(bilinear(image, polygonCentroid(tile.vertices)))
        : averageColor(image, tile.vertices)
  }));
}

export const colorInternals = { srgbToLinear, linearToSrgb, bilinear, averageColor };
