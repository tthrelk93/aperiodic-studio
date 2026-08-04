import { Delaunay } from "d3-delaunay";
import { bounds, boxesIntersect, intersectPolygons, polygonCentroid, seededRandom } from "./math";
import { colorizeTiles } from "./color";
import { scaleForBand, targetCountForBand } from "./depth";
import { generateGeometry } from "./generators";
import type { Artwork, ArtworkLayer, GeometryTile, RasterMask, RegionPolygon, RenderSettings, SourceImage, TilingKind } from "./types";
import { TILING_LABELS } from "./types";

function buildRegions(
  width: number,
  height: number,
  count: number,
  systems: TilingKind[],
  seed: number
): RegionPolygon[] {
  const random = seededRandom(seed * 31 + 7);
  let sites = Array.from({ length: count }, () => [
    width * (0.08 + random() * 0.84),
    height * (0.08 + random() * 0.84)
  ] as [number, number]);
  for (let relaxation = 0; relaxation < 2; relaxation += 1) {
    const delaunay = Delaunay.from(sites);
    const voronoi = delaunay.voronoi([0, 0, width, height]);
    sites = sites.map((site, index) => {
      const polygon = voronoi.cellPolygon(index);
      if (!polygon) return site;
      const centroid = polygonCentroid(polygon.slice(0, -1).map(([x, y]) => ({ x, y })));
      const jitter = relaxation === 1 ? 0.12 : 0;
      return [
        centroid.x * (1 - jitter) + site[0] * jitter,
        centroid.y * (1 - jitter) + site[1] * jitter
      ];
    });
  }
  const delaunay = Delaunay.from(sites);
  const voronoi = delaunay.voronoi([0, 0, width, height]);
  const order = systems.slice().sort(() => random() - 0.5);
  const regions: RegionPolygon[] = [];
  for (let index = 0; index < sites.length; index += 1) {
    const polygon = voronoi.cellPolygon(index);
    if (!polygon) continue;
    regions.push({
      id: `region-${index}`,
      system: order[index % order.length],
      vertices: polygon.slice(0, -1).map(([x, y]) => ({ x, y }))
    });
  }
  return regions;
}

function mixGeometry(
  width: number,
  height: number,
  settings: RenderSettings,
  targetTileCount = settings.targetTileCount
): { tiles: GeometryTile[]; regions: RegionPolygon[] } {
  const systems = settings.systems.length >= 2 ? settings.systems : (["penrose", "spectre"] as TilingKind[]);
  const regions = buildRegions(width, height, settings.mix.regionCount, systems, settings.seed);
  const systemTiles = new Map<TilingKind, GeometryTile[]>();
  systems.forEach((system, index) => {
    systemTiles.set(
      system,
      generateGeometry(
        system,
        width,
        height,
        targetTileCount,
        settings.rotation + index * 11,
        settings.phase,
        settings.seed + index * 101
      )
    );
  });
  const output: GeometryTile[] = [];
  for (const region of regions) {
    const regionBounds = bounds(region.vertices);
    for (const tile of systemTiles.get(region.system) ?? []) {
      if (!boxesIntersect(regionBounds, bounds(tile.vertices))) continue;
      const fragments = intersectPolygons(tile.vertices, region.vertices);
      fragments.forEach((vertices, fragmentIndex) => {
        output.push({ ...tile, id: `${tile.id}-${region.id}-${fragmentIndex}`, vertices });
      });
    }
  }
  return { tiles: output, regions };
}

function activeDepthMasks(settings: RenderSettings, masks: RasterMask[]): RasterMask[] {
  if (!settings.depth.enabled || settings.depth.nearScale <= 1.001 || masks.length === 0) return [];
  return masks
    .slice(0, settings.depth.bandCount)
    .filter((mask) => mask.alpha.some((value) => value > 0));
}

function systemLayers(
  image: SourceImage,
  settings: RenderSettings,
  system: TilingKind,
  systemIndex: number,
  masks: RasterMask[]
): ArtworkLayer[] {
  if (masks.length === 0) {
    const geometry = generateGeometry(
      system,
      image.width,
      image.height,
      settings.targetTileCount,
      settings.rotation,
      settings.phase,
      settings.seed + systemIndex * 101
    );
    return [{ id: `${system}-base`, scale: 1, tiles: colorizeTiles(geometry, image, settings.sampling) }];
  }
  return masks.map((mask, bandIndex) => {
    const scale = scaleForBand(bandIndex, settings.depth.bandCount, settings.depth.nearScale);
    const geometry = generateGeometry(
      system,
      image.width,
      image.height,
      targetCountForBand(settings.targetTileCount, scale),
      settings.rotation,
      settings.phase,
      settings.seed + systemIndex * 101
    );
    return {
      id: `${system}-${mask.id}`,
      scale,
      maskId: mask.id,
      tiles: colorizeTiles(geometry, image, settings.sampling, mask)
    };
  });
}

export function generateArtworks(image: SourceImage, settings: RenderSettings, masks: RasterMask[] = []): Artwork[] {
  const { width, height } = image;
  const depthMasks = activeDepthMasks(settings, masks);
  if (settings.mode === "mixed") {
    const layerInputs = depthMasks.length > 0 ? depthMasks : [undefined];
    let regions: RegionPolygon[] | undefined;
    const layers = layerInputs.map((mask, bandIndex) => {
      const scale = mask ? scaleForBand(bandIndex, settings.depth.bandCount, settings.depth.nearScale) : 1;
      const mixed = mixGeometry(width, height, settings, targetCountForBand(settings.targetTileCount, scale));
      regions ??= mixed.regions;
      return {
        id: mask ? `mixed-${mask.id}` : "mixed-base",
        scale,
        maskId: mask?.id,
        tiles: colorizeTiles(mixed.tiles, image, settings.sampling, mask)
      };
    });
    return [
      {
        id: "mixed",
        label: "Mixed systems",
        width,
        height,
        layers,
        regions
      }
    ];
  }
  const systems = settings.mode === "single" ? [settings.systems[0] ?? "penrose"] : settings.systems;
  return systems.map((system, index) => {
    return {
      id: system,
      label: TILING_LABELS[system],
      system,
      width,
      height,
      layers: systemLayers(image, settings, system, index, depthMasks)
    };
  });
}
