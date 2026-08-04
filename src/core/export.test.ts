import { describe, expect, it } from "vitest";
import { buildSvg } from "./export";
import { DEFAULT_SETTINGS, type Artwork } from "./types";

describe("SVG export", () => {
  it("writes geometry, metadata, and the image viewBox", () => {
    const artwork: Artwork = {
      id: "test",
      label: "Test",
      system: "penrose",
      width: 100,
      height: 80,
      tiles: [{
        id: "one",
        system: "penrose",
        shape: "thick rhomb",
        vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
        fill: { r: 10, g: 20, b: 30, a: 1 }
      }]
    };
    const svg = buildSvg([artwork], DEFAULT_SETTINGS);
    expect(svg).toContain('viewBox="0 0 100 80"');
    expect(svg).toContain('points="0,0 100,0 100,80 0,80"');
    expect(svg).toContain("Aperiodic Studio");
  });
});
