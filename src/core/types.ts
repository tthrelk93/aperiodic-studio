export type TilingKind = "penrose" | "ammann-beenker" | "spectre";
export type AppMode = "single" | "compare" | "mixed";
export type SamplingMode = "average" | "center";

export interface Point {
  x: number;
  y: number;
}

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface BorderSettings {
  enabled: boolean;
  color: string;
  width: number;
}

export interface BackgroundSettings {
  transparent: boolean;
  color: string;
}

export interface MixSettings {
  regionCount: number;
  feather: number;
  seamWidth: number;
  seamColor: string;
}

export interface TilePolygon {
  id: string;
  system: TilingKind;
  shape: string;
  vertices: Point[];
  fill: RGBA;
}

export interface GeometryTile extends Omit<TilePolygon, "fill"> {}

export interface RegionPolygon {
  id: string;
  system: TilingKind;
  vertices: Point[];
}

export interface Artwork {
  id: string;
  label: string;
  system?: TilingKind;
  width: number;
  height: number;
  tiles: TilePolygon[];
  regions?: RegionPolygon[];
}

export interface RenderSettings {
  mode: AppMode;
  systems: TilingKind[];
  targetTileCount: number;
  sampling: SamplingMode;
  rotation: number;
  phase: Point;
  seed: number;
  border: BorderSettings;
  background: BackgroundSettings;
  mix: MixSettings;
}

export interface SourceImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface Camera {
  zoom: number;
  pan: Point;
}

export type WorkerRequest =
  | { type: "set-image"; image: SourceImage }
  | { type: "generate"; requestId: number; settings: RenderSettings };

export type WorkerResponse =
  | { type: "image-ready" }
  | { type: "result"; requestId: number; artworks: Artwork[]; elapsedMs: number }
  | { type: "error"; requestId?: number; message: string };

export const TILING_LABELS: Record<TilingKind, string> = {
  penrose: "Penrose rhombs",
  "ammann-beenker": "Ammann–Beenker",
  spectre: "Spectre"
};

export const DEFAULT_SETTINGS: RenderSettings = {
  mode: "single",
  systems: ["penrose", "ammann-beenker", "spectre"],
  targetTileCount: 2600,
  sampling: "average",
  rotation: 0,
  phase: { x: 0, y: 0 },
  seed: 173,
  border: { enabled: true, color: "#141510", width: 0.65 },
  background: { transparent: false, color: "#f3f1e8" },
  mix: { regionCount: 7, feather: 0, seamWidth: 1.2, seamColor: "#f3f1e8" }
};
