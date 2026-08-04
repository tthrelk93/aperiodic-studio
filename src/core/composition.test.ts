import { describe, expect, it } from "vitest";
import { generateArtworks } from "./composition";
import { DEFAULT_SETTINGS, type RasterMask, type SourceImage } from "./types";

function fixture(): SourceImage {
  const width = 120;
  const height = 80;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = index % width;
    data[index * 4 + 1] = 120;
    data[index * 4 + 2] = 200;
    data[index * 4 + 3] = 255;
  }
  return { width, height, data };
}

function masks(): RasterMask[] {
  return Array.from({ length: 3 }, (_, band) => ({
    id: `depth-band-${band}`,
    width: 12,
    height: 8,
    alpha: Uint8ClampedArray.from({ length: 96 }, (_, index) => Math.floor((index % 12) / 4) === band ? 255 : 0)
  }));
}

describe("depth-aware composition", () => {
  it("generates deterministic masked layers with progressively coarser geometry", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      targetTileCount: 500,
      systems: ["penrose" as const],
      depth: { ...DEFAULT_SETTINGS.depth, enabled: true, bandCount: 3, nearScale: 2.5 }
    };
    const first = generateArtworks(fixture(), settings, masks());
    const second = generateArtworks(fixture(), settings, masks());
    expect(first).toEqual(second);
    expect(first[0].layers).toHaveLength(3);
    expect(first[0].layers.map((layer) => layer.maskId)).toEqual(["depth-band-0", "depth-band-1", "depth-band-2"]);
    expect(first[0].layers[0].scale).toBe(1);
    expect(first[0].layers[2].scale).toBeCloseTo(2.5);
    expect(first[0].layers[0].tiles.length).toBeGreaterThan(first[0].layers[2].tiles.length);
  });

  it("keeps mixed regions while adding depth layers", () => {
    const settings = {
      ...DEFAULT_SETTINGS,
      mode: "mixed" as const,
      targetTileCount: 500,
      systems: ["penrose" as const, "spectre" as const],
      depth: { ...DEFAULT_SETTINGS.depth, enabled: true, bandCount: 3, nearScale: 2 }
    };
    const [artwork] = generateArtworks(fixture(), settings, masks());
    expect(artwork.layers).toHaveLength(3);
    expect(artwork.regions?.length).toBe(settings.mix.regionCount);
    expect(artwork.layers.every((layer) => layer.tiles.length > 0)).toBe(true);
  });
});
