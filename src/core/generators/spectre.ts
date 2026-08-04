import {
  IDENTITY,
  bounds,
  boxesIntersect,
  clipToRect,
  multiplyMatrix,
  polygonArea,
  rotation,
  scaling,
  transformPoint,
  translation,
  type Matrix
} from "../math";
import type { GeometryTile, Point } from "../types";

type SpectreLabel = "Gamma" | "Delta" | "Theta" | "Lambda" | "Xi" | "Pi" | "Sigma" | "Phi" | "Psi";

interface RectBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface LevelDefinition {
  transforms: Matrix[];
  quad: Point[];
  labelBounds: Record<SpectreLabel, RectBounds>;
}

const LABELS: SpectreLabel[] = ["Gamma", "Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Phi", "Psi"];

const RULES: Record<SpectreLabel, Array<SpectreLabel | null>> = {
  Gamma: ["Pi", "Delta", null, "Theta", "Sigma", "Xi", "Phi", "Gamma"],
  Delta: ["Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
  Theta: ["Psi", "Delta", "Pi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
  Lambda: ["Psi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
  Xi: ["Psi", "Delta", "Pi", "Phi", "Sigma", "Psi", "Phi", "Gamma"],
  Pi: ["Psi", "Delta", "Xi", "Phi", "Sigma", "Psi", "Phi", "Gamma"],
  Sigma: ["Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Lambda", "Gamma"],
  Phi: ["Psi", "Delta", "Psi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
  Psi: ["Psi", "Delta", "Psi", "Phi", "Sigma", "Psi", "Phi", "Gamma"]
};

const BASE_SHAPE: Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1.5, y: -0.8660254037844386 },
  { x: 2.366025403784439, y: -0.36602540378443865 },
  { x: 2.366025403784439, y: 0.6339745962155614 },
  { x: 3.366025403784439, y: 0.6339745962155614 },
  { x: 3.866025403784439, y: 1.5 },
  { x: 3, y: 2 },
  { x: 2.133974596215561, y: 1.5 },
  { x: 1.6339745962155614, y: 2.3660254037844393 },
  { x: 0.6339745962155614, y: 2.3660254037844393 },
  { x: -0.3660254037844386, y: 2.3660254037844393 },
  { x: -0.866025403784439, y: 1.5 },
  { x: 0, y: 1 }
];

const BASE_QUAD = [BASE_SHAPE[3], BASE_SHAPE[5], BASE_SHAPE[7], BASE_SHAPE[11]];
const GAMMA_SECOND = multiplyMatrix(translation(BASE_SHAPE[8].x, BASE_SHAPE[8].y), rotation(Math.PI / 6));
const BASE_AREA = Math.abs(polygonArea(BASE_SHAPE));

function transformBounds(rect: RectBounds, matrix: Matrix): RectBounds {
  return bounds([
    transformPoint(matrix, { x: rect.minX, y: rect.minY }),
    transformPoint(matrix, { x: rect.maxX, y: rect.minY }),
    transformPoint(matrix, { x: rect.maxX, y: rect.maxY }),
    transformPoint(matrix, { x: rect.minX, y: rect.maxY })
  ]);
}

function unionBounds(rectangles: RectBounds[]): RectBounds {
  return {
    minX: Math.min(...rectangles.map((rect) => rect.minX)),
    minY: Math.min(...rectangles.map((rect) => rect.minY)),
    maxX: Math.max(...rectangles.map((rect) => rect.maxX)),
    maxY: Math.max(...rectangles.map((rect) => rect.maxY))
  };
}

function baseLabelBounds(): Record<SpectreLabel, RectBounds> {
  const base = bounds(BASE_SHAPE);
  const output = {} as Record<SpectreLabel, RectBounds>;
  for (const label of LABELS) output[label] = base;
  output.Gamma = unionBounds([base, transformBounds(base, GAMMA_SECOND)]);
  return output;
}

function buildLevel(quad: Point[], previousBounds: Record<SpectreLabel, RectBounds>): LevelDefinition {
  const reflected: Matrix = [-1, 0, 0, 0, 1, 0];
  const transformRules: Array<[number, number, number]> = [
    [60, 3, 1],
    [0, 2, 0],
    [60, 3, 1],
    [60, 3, 1],
    [0, 2, 0],
    [60, 3, 1],
    [-120, 3, 3]
  ];
  const transforms: Matrix[] = [IDENTITY];
  let totalAngle = 0;
  let currentRotation = IDENTITY;
  let transformedQuad = quad.slice();
  for (const [angle, from, to] of transformRules) {
    totalAngle += angle;
    if (angle !== 0) {
      currentRotation = rotation((totalAngle * Math.PI) / 180);
      transformedQuad = quad.map((point) => transformPoint(currentRotation, point));
    }
    const destination = transformPoint(transforms[transforms.length - 1], quad[from]);
    const source = transformedQuad[to];
    transforms.push(multiplyMatrix(translation(destination.x - source.x, destination.y - source.y), currentRotation));
  }
  for (let index = 0; index < transforms.length; index += 1) {
    transforms[index] = multiplyMatrix(reflected, transforms[index]);
  }

  const nextQuad = [
    transformPoint(transforms[6], quad[2]),
    transformPoint(transforms[5], quad[1]),
    transformPoint(transforms[3], quad[2]),
    transformPoint(transforms[0], quad[1])
  ];
  const labelBounds = {} as Record<SpectreLabel, RectBounds>;
  for (const label of LABELS) {
    const childBounds: RectBounds[] = [];
    RULES[label].forEach((child, index) => {
      if (child) childBounds.push(transformBounds(previousBounds[child], transforms[index]));
    });
    labelBounds[label] = unionBounds(childBounds);
  }
  return { transforms, quad: nextQuad, labelBounds };
}

function buildLevels(count: number): LevelDefinition[] {
  const levels: LevelDefinition[] = [];
  let quad = BASE_QUAD;
  let previousBounds = baseLabelBounds();
  for (let index = 0; index < count; index += 1) {
    const level = buildLevel(quad, previousBounds);
    levels.push(level);
    quad = level.quad;
    previousBounds = level.labelBounds;
  }
  return levels;
}

function addLeaf(
  output: GeometryTile[],
  matrix: Matrix,
  label: SpectreLabel,
  width: number,
  height: number,
  counter: { value: number }
): void {
  const addShape = (shapeMatrix: Matrix, suffix: string) => {
    const polygon = BASE_SHAPE.map((point) => transformPoint(shapeMatrix, point));
    for (const clipped of clipToRect(polygon, width, height)) {
      output.push({
        id: `spectre-${counter.value++}${suffix}`,
        system: "spectre",
        shape: label === "Gamma" ? "mystic spectre" : "spectre",
        vertices: clipped
      });
    }
  };
  addShape(matrix, "a");
  if (label === "Gamma") addShape(multiplyMatrix(matrix, GAMMA_SECOND), "b");
}

export function generateSpectre(
  width: number,
  height: number,
  targetTileCount: number,
  rotationDegrees: number,
  phase: Point,
  seed: number
): GeometryTile[] {
  const edgeScale = Math.sqrt((width * height) / (targetTileCount * BASE_AREA));
  const levels = buildLevels(8);
  const rootLabel = LABELS[Math.abs(seed) % LABELS.length];
  let depth = 1;
  for (; depth < levels.length; depth += 1) {
    const rect = levels[depth - 1].labelBounds[rootLabel];
    if ((rect.maxX - rect.minX) * edgeScale > width * 2.1 && (rect.maxY - rect.minY) * edgeScale > height * 2.1) {
      break;
    }
  }
  depth = Math.min(depth, levels.length);
  const rootBounds = levels[depth - 1].labelBounds[rootLabel];
  const rootCenter = {
    x: (rootBounds.minX + rootBounds.maxX) / 2,
    y: (rootBounds.minY + rootBounds.maxY) / 2
  };
  const rootMatrix = multiplyMatrix(
    translation(width / 2 + phase.x * edgeScale, height / 2 + phase.y * edgeScale),
    multiplyMatrix(
      rotation((rotationDegrees * Math.PI) / 180),
      multiplyMatrix(scaling(edgeScale), translation(-rootCenter.x, -rootCenter.y))
    )
  );
  const viewport = { minX: -edgeScale * 3, minY: -edgeScale * 3, maxX: width + edgeScale * 3, maxY: height + edgeScale * 3 };
  const output: GeometryTile[] = [];
  const counter = { value: 0 };

  const visit = (label: SpectreLabel, currentDepth: number, matrix: Matrix): void => {
    if (currentDepth === 0) {
      addLeaf(output, matrix, label, width, height, counter);
      return;
    }
    const level = levels[currentDepth - 1];
    RULES[label].forEach((child, index) => {
      if (!child) return;
      const childMatrix = multiplyMatrix(matrix, level.transforms[index]);
      const childRect = currentDepth === 1 ? baseLabelBounds()[child] : levels[currentDepth - 2].labelBounds[child];
      if (boxesIntersect(transformBounds(childRect, childMatrix), viewport)) visit(child, currentDepth - 1, childMatrix);
    });
  };

  visit(rootLabel, depth, rootMatrix);
  return output;
}

export const SPECTRE_BASE_AREA = BASE_AREA;
