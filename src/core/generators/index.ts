import type { GeometryTile, Point, TilingKind } from "../types";
import { generateQuasicrystal } from "./quasicrystal";
import { generateSpectre } from "./spectre";

export function generateGeometry(
  kind: TilingKind,
  width: number,
  height: number,
  targetTileCount: number,
  rotation: number,
  phase: Point,
  seed: number
): GeometryTile[] {
  if (kind === "spectre") return generateSpectre(width, height, targetTileCount, rotation, phase, seed);
  return generateQuasicrystal(kind, width, height, targetTileCount, rotation, phase, seed);
}
