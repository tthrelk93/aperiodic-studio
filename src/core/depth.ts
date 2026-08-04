import type {
  DepthAnalysis,
  DepthBrushStroke,
  DepthSettings,
  Point,
  RasterMask,
  ScalarField,
  SourceImage
} from "./types";

const clamp = (value: number, minimum = 0, maximum = 1) => Math.min(maximum, Math.max(minimum, value));

function fieldIndex(field: { width: number; height: number }, x: number, y: number): number {
  return Math.min(field.height - 1, Math.max(0, y)) * field.width + Math.min(field.width - 1, Math.max(0, x));
}

export function sampleField(field: ScalarField | RasterMask, x: number, y: number): number {
  const data = "data" in field ? field.data : field.alpha;
  const px = clamp(x, 0, field.width - 1);
  const py = clamp(y, 0, field.height - 1);
  const x0 = Math.floor(px);
  const y0 = Math.floor(py);
  const x1 = Math.min(field.width - 1, x0 + 1);
  const y1 = Math.min(field.height - 1, y0 + 1);
  const tx = px - x0;
  const ty = py - y0;
  const top = data[fieldIndex(field, x0, y0)] * (1 - tx) + data[fieldIndex(field, x1, y0)] * tx;
  const bottom = data[fieldIndex(field, x0, y1)] * (1 - tx) + data[fieldIndex(field, x1, y1)] * tx;
  return (top * (1 - ty) + bottom * ty) / 255;
}

export function normalizeDepth(
  values: ArrayLike<number>,
  width: number,
  height: number,
  highIsNear = true
): ScalarField {
  const finite: number[] = [];
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (Number.isFinite(value)) finite.push(value);
  }
  finite.sort((a, b) => a - b);
  const low = finite[Math.floor(Math.max(0, finite.length - 1) * 0.02)] ?? 0;
  const high = finite[Math.floor(Math.max(0, finite.length - 1) * 0.98)] ?? low + 1;
  const span = Math.max(1e-8, high - low);
  const data = new Uint8ClampedArray(width * height);
  for (let index = 0; index < data.length; index += 1) {
    const normalized = clamp((Number(values[index] ?? low) - low) / span);
    data[index] = Math.round((highIsNear ? normalized : 1 - normalized) * 255);
  }
  return { width, height, data };
}

function imageLuminance(image: SourceImage): Float32Array {
  const result = new Float32Array(image.width * image.height);
  for (let index = 0; index < result.length; index += 1) {
    const offset = index * 4;
    const alpha = image.data[offset + 3] / 255;
    const red = image.data[offset] * alpha + 128 * (1 - alpha);
    const green = image.data[offset + 1] * alpha + 128 * (1 - alpha);
    const blue = image.data[offset + 2] * alpha + 128 * (1 - alpha);
    result[index] = (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255;
  }
  return result;
}

export function buildEdgeField(image: SourceImage): ScalarField {
  const guide = imageLuminance(image);
  const data = new Uint8ClampedArray(image.width * image.height);
  let maximum = 1e-6;
  const magnitudes = new Float32Array(data.length);
  const at = (x: number, y: number) => guide[fieldIndex(image, x, y)];
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const gx =
        -at(x - 1, y - 1) + at(x + 1, y - 1) - 2 * at(x - 1, y) + 2 * at(x + 1, y) -
        at(x - 1, y + 1) + at(x + 1, y + 1);
      const gy =
        -at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1) +
        at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1);
      const magnitude = Math.hypot(gx, gy);
      magnitudes[y * image.width + x] = magnitude;
      maximum = Math.max(maximum, magnitude);
    }
  }
  const normalizer = Math.max(0.12, maximum * 0.55);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.round(Math.sqrt(clamp(magnitudes[index] / normalizer)) * 255);
  }
  return { width: image.width, height: image.height, data };
}

function boxMean(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) return values.slice();
  const integralWidth = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let row = 0;
    for (let x = 0; x < width; x += 1) {
      row += values[y * width + x];
      integral[(y + 1) * integralWidth + x + 1] = integral[y * integralWidth + x + 1] + row;
    }
  }
  const output = new Float32Array(values.length);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const sum =
        integral[(y1 + 1) * integralWidth + x1 + 1] - integral[y0 * integralWidth + x1 + 1] -
        integral[(y1 + 1) * integralWidth + x0] + integral[y0 * integralWidth + x0];
      output[y * width + x] = sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
    }
  }
  return output;
}

export function guidedSmooth(depth: ScalarField, image: SourceImage, amount: number): ScalarField {
  const radius = Math.round(clamp(amount / 100) * 18);
  if (radius === 0) return { ...depth, data: depth.data.slice() };
  const guide = imageLuminance(image);
  const source = Float32Array.from(depth.data, (value) => value / 255);
  const guideSquared = Float32Array.from(guide, (value) => value * value);
  const guideSource = Float32Array.from(guide, (value, index) => value * source[index]);
  const meanGuide = boxMean(guide, depth.width, depth.height, radius);
  const meanSource = boxMean(source, depth.width, depth.height, radius);
  const corrGuide = boxMean(guideSquared, depth.width, depth.height, radius);
  const corrGuideSource = boxMean(guideSource, depth.width, depth.height, radius);
  const coefficientA = new Float32Array(source.length);
  const coefficientB = new Float32Array(source.length);
  const epsilon = 0.0025;
  for (let index = 0; index < source.length; index += 1) {
    const variance = corrGuide[index] - meanGuide[index] * meanGuide[index];
    const covariance = corrGuideSource[index] - meanGuide[index] * meanSource[index];
    coefficientA[index] = covariance / (variance + epsilon);
    coefficientB[index] = meanSource[index] - coefficientA[index] * meanGuide[index];
  }
  const meanA = boxMean(coefficientA, depth.width, depth.height, radius);
  const meanB = boxMean(coefficientB, depth.width, depth.height, radius);
  const data = new Uint8ClampedArray(source.length);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.round(clamp(meanA[index] * guide[index] + meanB[index]) * 255);
  }
  return { width: depth.width, height: depth.height, data };
}

function pointToSegmentDistance(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared < 1e-12) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared);
  return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
}

function rasterizeStroke(
  stroke: DepthBrushStroke,
  width: number,
  height: number,
  visit: (index: number, alpha: number) => void
): void {
  const radius = Math.max(1, stroke.size * Math.min(width, height) * 0.5);
  const softness = clamp(stroke.softness);
  const innerRadius = radius * (1 - softness);
  const points = stroke.points.length > 0 ? stroke.points : [{ x: 0.5, y: 0.5 }];
  const segments = points.length === 1 ? [[points[0], points[0]]] : points.slice(1).map((point, index) => [points[index], point]);
  for (const [normalizedStart, normalizedEnd] of segments) {
    const start = { x: normalizedStart.x * (width - 1), y: normalizedStart.y * (height - 1) };
    const end = { x: normalizedEnd.x * (width - 1), y: normalizedEnd.y * (height - 1) };
    const minX = Math.max(0, Math.floor(Math.min(start.x, end.x) - radius));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(start.x, end.x) + radius));
    const minY = Math.max(0, Math.floor(Math.min(start.y, end.y) - radius));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(start.y, end.y) + radius));
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const distance = pointToSegmentDistance({ x, y }, start, end);
        if (distance > radius) continue;
        const falloff = distance <= innerRadius || radius === innerRadius
          ? 1
          : 1 - (distance - innerRadius) / Math.max(1e-6, radius - innerRadius);
        visit(y * width + x, clamp(falloff * stroke.strength));
      }
    }
  }
}

function applyCorrectionStrokes(base: ScalarField, strokes: DepthBrushStroke[], layer: "depth" | "subject"): ScalarField {
  const values = Float32Array.from(base.data, (value) => value / 255);
  const correction = new Float32Array(values.length);
  const opacity = new Float32Array(values.length);
  for (const stroke of strokes.filter((candidate) => candidate.layer === layer)) {
    rasterizeStroke(stroke, base.width, base.height, (index, alpha) => {
      if (stroke.tool === "erase") {
        opacity[index] *= 1 - alpha;
        return;
      }
      const target = stroke.tool === "near" || stroke.tool === "add" ? 1 : 0;
      if (opacity[index] <= 1e-6) correction[index] = target;
      else correction[index] += (target - correction[index]) * alpha;
      opacity[index] = clamp(opacity[index] + alpha * (1 - opacity[index]));
    });
  }
  const data = new Uint8ClampedArray(values.length);
  for (let index = 0; index < data.length; index += 1) {
    data[index] = Math.round(clamp(values[index] + (correction[index] - values[index]) * opacity[index]) * 255);
  }
  return { width: base.width, height: base.height, data };
}

function resizeField(source: ScalarField, width: number, height: number): ScalarField {
  if (source.width === width && source.height === height) return { ...source, data: source.data.slice() };
  const data = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const sourceX = width <= 1 ? 0 : (x / (width - 1)) * (source.width - 1);
      const sourceY = height <= 1 ? 0 : (y / (height - 1)) * (source.height - 1);
      data[y * width + x] = Math.round(sampleField(source, sourceX, sourceY) * 255);
    }
  }
  return { width, height, data };
}

function blurBand(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  let output = values;
  const passRadius = Math.max(1, Math.ceil(radius / 2));
  for (let pass = 0; pass < 2; pass += 1) output = boxMean(output, width, height, passRadius);
  return output;
}

export function buildBandMasks(field: ScalarField, bandCount: number, feather: number): RasterMask[] {
  const count = Math.round(clamp(bandCount, 3, 6));
  let channels = Array.from({ length: count }, () => new Float32Array(field.data.length));
  for (let index = 0; index < field.data.length; index += 1) {
    const band = Math.round((field.data[index] / 255) * (count - 1));
    channels[band][index] = 1;
  }
  if (feather > 0) channels = channels.map((channel) => blurBand(channel, field.width, field.height, feather));
  const masks = channels.map((_, index) => ({
    id: `depth-band-${index}`,
    width: field.width,
    height: field.height,
    alpha: new Uint8ClampedArray(field.data.length)
  }));
  for (let pixel = 0; pixel < field.data.length; pixel += 1) {
    let total = 0;
    for (const channel of channels) total += channel[pixel];
    if (total <= 1e-8) {
      masks[0].alpha[pixel] = 255;
      continue;
    }
    let assigned = 0;
    for (let band = 0; band < masks.length; band += 1) {
      const value = band === masks.length - 1
        ? 255 - assigned
        : Math.round((channels[band][pixel] / total) * 255);
      masks[band].alpha[pixel] = Math.max(0, Math.min(255 - assigned, value));
      assigned += masks[band].alpha[pixel];
    }
  }
  return masks;
}

export function composeDepthAnalysis(
  rawDepth: ScalarField,
  subjectInput: ScalarField | undefined,
  image: SourceImage,
  settings: DepthSettings,
  strokes: DepthBrushStroke[]
): DepthAnalysis {
  const alignedRaw = resizeField(rawDepth, image.width, image.height);
  const oriented = settings.invert
    ? { ...alignedRaw, data: Uint8ClampedArray.from(alignedRaw.data, (value) => 255 - value) }
    : alignedRaw;
  let effective = guidedSmooth(oriented, image, settings.smoothing);
  let subject: ScalarField | undefined;
  if (subjectInput) {
    subject = applyCorrectionStrokes(resizeField(subjectInput, image.width, image.height), strokes, "subject");
    if (settings.subjectEnabled && settings.subjectBoost > 0) {
      const boosted = effective.data.slice();
      for (let index = 0; index < boosted.length; index += 1) {
        const depth = boosted[index] / 255;
        const mask = subject.data[index] / 255;
        boosted[index] = Math.round((depth + mask * settings.subjectBoost * (1 - depth)) * 255);
      }
      effective = { ...effective, data: boosted };
    }
  }
  effective = applyCorrectionStrokes(effective, strokes, "depth");
  const edges = buildEdgeField(image);
  const scaleData = effective.data.slice();
  for (let index = 0; index < scaleData.length; index += 1) {
    const protectedDepth = (scaleData[index] / 255) * (1 - settings.edgeProtection * (edges.data[index] / 255));
    scaleData[index] = Math.round(clamp(protectedDepth) * 255);
  }
  const scaleField = { width: image.width, height: image.height, data: scaleData };
  return {
    rawDepth: alignedRaw,
    effectiveDepth: effective,
    scaleField,
    subject,
    masks: buildBandMasks(scaleField, settings.bandCount, settings.feather)
  };
}

export function scaleForBand(index: number, count: number, nearScale: number): number {
  if (count <= 1) return 1;
  return Math.max(1, nearScale) ** (index / (count - 1));
}

export function targetCountForBand(targetTileCount: number, scale: number): number {
  return Math.max(32, Math.round(targetTileCount / (scale * scale)));
}

export const depthInternals = { resizeField, applyCorrectionStrokes, imageLuminance };
