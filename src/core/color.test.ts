import { describe, expect, it } from "vitest";
import { colorizeTiles } from "./color";
import type { GeometryTile, RasterMask, SourceImage } from "./types";

const tile: GeometryTile = {
  id: "tile",
  system: "penrose",
  shape: "thick rhomb",
  vertices: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }]
};

describe("tile color sampling", () => {
  it("preserves a solid color in both sampling modes", () => {
    const data = new Uint8ClampedArray(4 * 4 * 4);
    for (let index = 0; index < data.length; index += 4) {
      data[index] = 64;
      data[index + 1] = 128;
      data[index + 2] = 220;
      data[index + 3] = 255;
    }
    const image: SourceImage = { width: 4, height: 4, data };
    expect(colorizeTiles([tile], image, "center")[0].fill).toEqual({ r: 64, g: 128, b: 220, a: 1 });
    expect(colorizeTiles([tile], image, "average")[0].fill).toEqual({ r: 64, g: 128, b: 220, a: 1 });
  });

  it("averages transparency with premultiplied color", () => {
    const image: SourceImage = {
      width: 2,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 0, 0, 255, 0,
        255, 0, 0, 255, 0, 0, 255, 0
      ])
    };
    const result = colorizeTiles([tile], image, "average")[0].fill;
    expect(result.r).toBeGreaterThan(240);
    expect(result.b).toBeLessThan(20);
    expect(result.a).toBeGreaterThan(0.4);
    expect(result.a).toBeLessThan(0.7);
  });

  it("weights samples by the visible part of a depth mask", () => {
    const image: SourceImage = {
      width: 4,
      height: 2,
      data: new Uint8ClampedArray([
        255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255,
        255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 0, 255, 255
      ])
    };
    const mask: RasterMask = {
      id: "left",
      width: 4,
      height: 2,
      alpha: new Uint8ClampedArray([255, 255, 0, 0, 255, 255, 0, 0])
    };
    const result = colorizeTiles([tile], image, "average", mask)[0].fill;
    expect(result.r).toBeGreaterThan(220);
    expect(result.b).toBeLessThan(70);
  });
});
