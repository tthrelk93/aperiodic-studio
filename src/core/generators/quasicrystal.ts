import { clipToRect, cross3, dot, seededRandom } from "../math";
import type { GeometryTile, Point, TilingKind } from "../types";

interface ProjectionSystem {
  kind: Extract<TilingKind, "penrose" | "ammann-beenker">;
  physical: Point[];
  internal: number[][];
  meanArea: number;
}

interface WindowPlane {
  normal: number[];
  support: number;
}

const penrose: ProjectionSystem = {
  kind: "penrose",
  physical: Array.from({ length: 5 }, (_, index) => ({
    x: Math.cos((index * Math.PI * 2) / 5),
    y: Math.sin((index * Math.PI * 2) / 5)
  })),
  internal: Array.from({ length: 5 }, (_, index) => [
    Math.cos((index * Math.PI * 4) / 5),
    Math.sin((index * Math.PI * 4) / 5),
    1
  ]),
  meanArea:
    (((1 + Math.sqrt(5)) / 2) * Math.sin((Math.PI * 2) / 5) + Math.sin(Math.PI / 5)) /
    ((1 + Math.sqrt(5)) / 2 + 1)
};

const ammannBeenker: ProjectionSystem = {
  kind: "ammann-beenker",
  physical: Array.from({ length: 4 }, (_, index) => ({
    x: Math.cos((index * Math.PI) / 4),
    y: Math.sin((index * Math.PI) / 4)
  })),
  internal: Array.from({ length: 4 }, (_, index) => [
    Math.cos((index * Math.PI * 3) / 4),
    Math.sin((index * Math.PI * 3) / 4)
  ]),
  meanArea: 2 / (1 + Math.sqrt(2))
};

function windowPlanes(generators: number[][]): WindowPlane[] {
  const dimension = generators[0].length;
  const normals: number[][] = [];
  if (dimension === 2) {
    for (const generator of generators) normals.push([-generator[1], generator[0]]);
  } else {
    for (let first = 0; first < generators.length; first += 1) {
      for (let second = first + 1; second < generators.length; second += 1) {
        const normal = cross3(generators[first], generators[second]);
        if (Math.hypot(...normal) > 1e-8) normals.push(normal);
      }
    }
  }
  return normals.map((normal) => ({
    normal,
    support: generators.reduce((sum, generator) => sum + Math.abs(dot(normal, generator)), 0) / 2
  }));
}

function project(index: number[], basis: number[][]): number[] {
  const output = Array.from({ length: basis[0].length }, () => 0);
  for (let axis = 0; axis < basis.length; axis += 1) {
    for (let dimension = 0; dimension < output.length; dimension += 1) {
      output[dimension] += index[axis] * basis[axis][dimension];
    }
  }
  return output;
}

function physicalProject(index: number[], basis: Point[]): Point {
  let x = 0;
  let y = 0;
  for (let axis = 0; axis < basis.length; axis += 1) {
    x += index[axis] * basis[axis].x;
    y += index[axis] * basis[axis].y;
  }
  return { x, y };
}

function key(index: number[]): string {
  return index.join(",");
}

function addAxis(index: number[], axis: number, amount = 1): number[] {
  const result = index.slice();
  result[axis] += amount;
  return result;
}

function generateAtScale(
  system: ProjectionSystem,
  width: number,
  height: number,
  edge: number,
  rotationDegrees: number,
  phase: Point,
  seed: number
): GeometryTile[] {
  const random = seededRandom(seed + (system.kind === "penrose" ? 19 : 43));
  const offset = Array.from({ length: system.internal[0].length }, () => 0);
  for (let axis = 0; axis < system.internal.length; axis += 1) {
    const coefficient = (random() - 0.5) * 0.13;
    for (let dimension = 0; dimension < offset.length; dimension += 1) {
      offset[dimension] += system.internal[axis][dimension] * coefficient;
    }
  }
  const planes = windowPlanes(system.internal);
  const accepted = new Map<string, { index: number[]; physical: Point }>();
  const rejected = new Set<string>();
  const start = Array.from({ length: system.physical.length }, () => 0);
  const queue: number[][] = [start];
  const radius = Math.hypot(width, height) / (2 * edge) + 5;

  const isAccepted = (index: number[]): boolean => {
    const indexKey = key(index);
    if (accepted.has(indexKey)) return true;
    if (rejected.has(indexKey)) return false;
    const internal = project(index, system.internal).map((value, dimension) => value + offset[dimension]);
    const inside = planes.every(({ normal, support }) => Math.abs(dot(normal, internal)) < support - 1e-7);
    if (!inside) rejected.add(indexKey);
    return inside;
  };

  while (queue.length > 0) {
    const index = queue.shift()!;
    const indexKey = key(index);
    if (accepted.has(indexKey) || !isAccepted(index)) continue;
    const physical = physicalProject(index, system.physical);
    if (Math.hypot(physical.x, physical.y) > radius) continue;
    accepted.set(indexKey, { index, physical });
    for (let axis = 0; axis < index.length; axis += 1) {
      for (const amount of [-1, 1]) {
        const neighbor = addAxis(index, axis, amount);
        const neighborPhysical = physicalProject(neighbor, system.physical);
        if (Math.hypot(neighborPhysical.x, neighborPhysical.y) <= radius + 1.5 && isAccepted(neighbor)) {
          queue.push(neighbor);
        }
      }
    }
  }

  const radians = (rotationDegrees * Math.PI) / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const center = { x: width / 2 + phase.x * edge, y: height / 2 + phase.y * edge };
  const mapPoint = (point: Point): Point => ({
    x: center.x + edge * (point.x * cosine - point.y * sine),
    y: center.y + edge * (point.x * sine + point.y * cosine)
  });

  const output: GeometryTile[] = [];
  let tileIndex = 0;
  for (const vertex of accepted.values()) {
    for (let first = 0; first < system.physical.length; first += 1) {
      for (let second = first + 1; second < system.physical.length; second += 1) {
        const firstIndex = addAxis(vertex.index, first);
        const secondIndex = addAxis(vertex.index, second);
        const diagonalIndex = addAxis(firstIndex, second);
        const firstVertex = accepted.get(key(firstIndex));
        const secondVertex = accepted.get(key(secondIndex));
        const diagonalVertex = accepted.get(key(diagonalIndex));
        if (!firstVertex || !secondVertex || !diagonalVertex) continue;
        const polygon = [
          mapPoint(vertex.physical),
          mapPoint(firstVertex.physical),
          mapPoint(diagonalVertex.physical),
          mapPoint(secondVertex.physical)
        ];
        const difference = Math.abs(first - second);
        const shape =
          system.kind === "penrose"
            ? difference === 1 || difference === 4
              ? "thick rhomb"
              : "thin rhomb"
            : difference === 2
              ? "square"
              : "silver rhomb";
        for (const clipped of clipToRect(polygon, width, height)) {
          output.push({
            id: `${system.kind}-${tileIndex++}`,
            system: system.kind,
            shape,
            vertices: clipped
          });
        }
      }
    }
  }
  return output;
}

export function generateQuasicrystal(
  kind: Extract<TilingKind, "penrose" | "ammann-beenker">,
  width: number,
  height: number,
  targetTileCount: number,
  rotationDegrees: number,
  phase: Point,
  seed: number
): GeometryTile[] {
  const system = kind === "penrose" ? penrose : ammannBeenker;
  let edge = Math.sqrt((width * height) / (targetTileCount * system.meanArea));
  let tiles = generateAtScale(system, width, height, edge, rotationDegrees, phase, seed);
  if (tiles.length > 0 && Math.abs(tiles.length - targetTileCount) / targetTileCount > 0.06) {
    edge *= Math.sqrt(tiles.length / targetTileCount);
    tiles = generateAtScale(system, width, height, edge, rotationDegrees, phase, seed);
  }
  return tiles;
}
