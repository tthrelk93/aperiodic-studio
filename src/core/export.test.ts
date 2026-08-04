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
      layers: [{
        id: "base",
        scale: 1,
        tiles: [{
          id: "one",
          system: "penrose",
          shape: "thick rhomb",
          vertices: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 80 }, { x: 0, y: 80 }],
          fill: { r: 10, g: 20, b: 30, a: 1 }
        }]
      }]
    };
    const svg = buildSvg([artwork], DEFAULT_SETTINGS);
    expect(svg).toContain('viewBox="0 0 100 80"');
    expect(svg).toContain('points="0,0 100,0 100,80 0,80"');
    expect(svg).toContain("Aperiodic Studio");
  });

  it("keeps tile polygons vector while applying an embedded depth mask", () => {
    const artwork: Artwork = {
      id: "masked",
      label: "Masked",
      system: "spectre",
      width: 20,
      height: 10,
      layers: [{
        id: "near",
        scale: 2.5,
        maskId: "depth-band-4",
        tiles: [{
          id: "tile",
          system: "spectre",
          shape: "spectre",
          vertices: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 10 }],
          fill: { r: 100, g: 120, b: 140, a: 1 }
        }]
      }]
    };
    const svg = buildSvg([artwork], DEFAULT_SETTINGS, new Map([["depth-band-4", "data:image/png;base64,abc"]]));
    expect(svg).toContain("<mask");
    expect(svg).toContain("data:image/png;base64,abc");
    expect(svg).toContain("<polygon");
    expect(svg).toContain('mask="url(#panel-0-depth-band-4)"');
  });
});
