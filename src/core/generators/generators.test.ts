import { describe, expect, it } from "vitest";
import { polygonArea } from "../math";
import { generateGeometry } from ".";
import type { TilingKind } from "../types";

const SYSTEMS: TilingKind[] = ["penrose", "ammann-beenker", "spectre"];

describe("tiling generators", () => {
  for (const system of SYSTEMS) {
    it(`${system} is deterministic and covers the viewport`, () => {
      const first = generateGeometry(system, 320, 240, 650, 17, { x: 0.2, y: -0.1 }, 73);
      const second = generateGeometry(system, 320, 240, 650, 17, { x: 0.2, y: -0.1 }, 73);
      expect(first).toEqual(second);
      expect(first.length).toBeGreaterThan(350);
      expect(first.length).toBeLessThan(1400);
      const area = first.reduce((sum, tile) => sum + Math.abs(polygonArea(tile.vertices)), 0);
      expect(area).toBeGreaterThan(320 * 240 * 0.97);
      expect(area).toBeLessThan(320 * 240 * 1.03);
      for (const tile of first) {
        expect(tile.vertices.length).toBeGreaterThanOrEqual(3);
        for (const point of tile.vertices) {
          expect(Number.isFinite(point.x)).toBe(true);
          expect(Number.isFinite(point.y)).toBe(true);
          expect(point.x).toBeGreaterThanOrEqual(-1e-6);
          expect(point.y).toBeGreaterThanOrEqual(-1e-6);
          expect(point.x).toBeLessThanOrEqual(320 + 1e-6);
          expect(point.y).toBeLessThanOrEqual(240 + 1e-6);
        }
      }
    });
  }
});
