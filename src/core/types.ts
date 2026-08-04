export type TilingKind = "penrose" | "ammann-beenker" | "spectre";
export type AppMode = "single" | "compare" | "mixed";
export type SamplingMode = "average" | "center";
export type PreviewMode = "mosaic" | "original" | "depth" | "scale" | "subject";
export type AnalysisTask = "depth" | "subject";
export type DepthEditorLayer = "depth" | "subject";
export type DepthBrushTool = "near" | "far" | "add" | "remove" | "erase";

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

export interface DepthSettings {
  enabled: boolean;
  nearScale: number;
  bandCount: number;
  smoothing: number;
  feather: number;
  invert: boolean;
  edgeProtection: number;
  subjectEnabled: boolean;
  subjectBoost: number;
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

export interface ScalarField {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface RasterMask {
  id: string;
  width: number;
  height: number;
  alpha: Uint8ClampedArray;
}

export interface ArtworkLayer {
  id: string;
  scale: number;
  maskId?: string;
  tiles: TilePolygon[];
}

export interface Artwork {
  id: string;
  label: string;
  system?: TilingKind;
  width: number;
  height: number;
  layers: ArtworkLayer[];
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
  depth: DepthSettings;
}

export interface SourceImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface DepthBrushStroke {
  id: string;
  layer: DepthEditorLayer;
  tool: DepthBrushTool;
  points: Point[];
  size: number;
  softness: number;
  strength: number;
}

export interface DepthAnalysis {
  rawDepth: ScalarField;
  effectiveDepth: ScalarField;
  scaleField: ScalarField;
  subject?: ScalarField;
  masks: RasterMask[];
}

export interface Camera {
  zoom: number;
  pan: Point;
}

export type WorkerRequest =
  | { type: "set-image"; image: SourceImage }
  | { type: "set-depth"; masks: RasterMask[] }
  | { type: "generate"; requestId: number; settings: RenderSettings };

export type WorkerResponse =
  | { type: "image-ready" }
  | { type: "depth-ready" }
  | { type: "result"; requestId: number; artworks: Artwork[]; masks: RasterMask[]; elapsedMs: number }
  | { type: "error"; requestId?: number; message: string };

export type AnalysisWorkerRequest =
  | { type: "set-image"; imageId: number; image: SourceImage; mock?: boolean }
  | {
      type: "analyze-depth" | "analyze-subject" | "compose";
      imageId: number;
      requestId: number;
      settings: DepthSettings;
      strokes: DepthBrushStroke[];
    };

export type AnalysisWorkerResponse =
  | { type: "image-ready"; imageId: number }
  | {
      type: "progress";
      imageId: number;
      requestId: number;
      task: AnalysisTask;
      message: string;
      percent?: number;
    }
  | {
      type: "result";
      imageId: number;
      requestId: number;
      completed: "depth" | "subject" | "compose";
      analysis: DepthAnalysis;
      elapsedMs: number;
    }
  | { type: "error"; imageId: number; requestId?: number; task?: AnalysisTask; message: string };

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
  mix: { regionCount: 7, feather: 0, seamWidth: 1.2, seamColor: "#f3f1e8" },
  depth: {
    enabled: false,
    nearScale: 2.5,
    bandCount: 5,
    smoothing: 40,
    feather: 8,
    invert: false,
    edgeProtection: 0.25,
    subjectEnabled: false,
    subjectBoost: 0.65
  }
};
