import { describe, expect, it } from "vitest";
import {
  buildBandMasks,
  composeDepthAnalysis,
  guidedSmooth,
  normalizeDepth,
  scaleForBand,
  targetCountForBand
} from "./depth";
import { DEFAULT_SETTINGS, type DepthBrushStroke, type ScalarField, type SourceImage } from "./types";

function grayImage(width: number, height: number, values: number[]): SourceImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    const value = values[index] ?? 128;
    data[index * 4] = value;
    data[index * 4 + 1] = value;
    data[index * 4 + 2] = value;
    data[index * 4 + 3] = 255;
  }
  return { width, height, data };
}

describe("depth analysis", () => {
  it("normalizes relative depth with a stable near direction", () => {
    const result = normalizeDepth(new Float32Array([2, 4, 6, 8]), 2, 2, true);
    expect(result.data[0]).toBe(0);
    expect(result.data[3]).toBe(255);
    const inverted = normalizeDepth(new Float32Array([2, 4, 6, 8]), 2, 2, false);
    expect(inverted.data[0]).toBe(255);
    expect(inverted.data[3]).toBe(0);
  });

  it("smooths noise while retaining a strong image edge", () => {
    const image = grayImage(6, 2, [0, 0, 0, 255, 255, 255, 0, 0, 0, 255, 255, 255]);
    const depth: ScalarField = {
      width: 6,
      height: 2,
      data: new Uint8ClampedArray([20, 100, 30, 220, 150, 230, 25, 90, 35, 215, 160, 225])
    };
    const smoothed = guidedSmooth(depth, image, 80);
    expect(Math.abs(smoothed.data[0] - smoothed.data[1])).toBeLessThan(80);
    expect(smoothed.data[2]).toBeLessThan(smoothed.data[3] - 80);
  });

  it("builds deterministic masks whose alpha sums to full coverage", () => {
    const field: ScalarField = { width: 4, height: 1, data: new Uint8ClampedArray([0, 85, 170, 255]) };
    const hard = buildBandMasks(field, 4, 0);
    const feathered = buildBandMasks(field, 4, 2);
    expect(hard).toHaveLength(4);
    for (let pixel = 0; pixel < field.data.length; pixel += 1) {
      expect(hard.reduce((sum, mask) => sum + mask.alpha[pixel], 0)).toBe(255);
      expect(feathered.reduce((sum, mask) => sum + mask.alpha[pixel], 0)).toBe(255);
    }
    expect(buildBandMasks(field, 4, 2)).toEqual(feathered);
  });

  it("applies subject emphasis, manual depth overrides, and edge protection in order", () => {
    const image = grayImage(8, 8, Array.from({ length: 64 }, (_, index) => index % 8 < 4 ? 0 : 255));
    const rawDepth: ScalarField = { width: 8, height: 8, data: new Uint8ClampedArray(64).fill(64) };
    const subject: ScalarField = { width: 8, height: 8, data: new Uint8ClampedArray(64).fill(255) };
    const stroke: DepthBrushStroke = {
      id: "far",
      layer: "depth",
      tool: "far",
      points: [{ x: 0.5, y: 0.5 }],
      size: 0.4,
      softness: 0,
      strength: 1
    };
    const result = composeDepthAnalysis(rawDepth, subject, image, {
      ...DEFAULT_SETTINGS.depth,
      subjectEnabled: true,
      subjectBoost: 1,
      smoothing: 0,
      edgeProtection: 1,
      feather: 0
    }, [stroke]);
    expect(result.effectiveDepth.data[0]).toBe(255);
    expect(result.effectiveDepth.data[4 * 8 + 4]).toBeLessThan(20);
    expect(result.scaleField.data[3]).toBeLessThan(result.effectiveDepth.data[3]);
  });

  it("keeps distant density fixed while scaling near bands", () => {
    expect(scaleForBand(0, 5, 2.5)).toBe(1);
    expect(scaleForBand(4, 5, 2.5)).toBeCloseTo(2.5);
    expect(targetCountForBand(30000, 1)).toBe(30000);
    expect(targetCountForBand(30000, 2.5)).toBe(4800);
  });
});
