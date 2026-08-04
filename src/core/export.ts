import { formatNumber } from "./math";
import type { Artwork, RenderSettings, TilePolygon } from "./types";

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[character]!);
}

function color(tile: TilePolygon): string {
  const { r, g, b, a } = tile.fill;
  return a >= 0.999 ? `rgb(${r} ${g} ${b})` : `rgba(${r} ${g} ${b} / ${formatNumber(a)})`;
}

function points(tile: TilePolygon): string {
  return tile.vertices.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(" ");
}

function panelLayout(artworks: Artwork[]): { width: number; height: number; panels: Array<{ artwork: Artwork; x: number; y: number }> } {
  if (artworks.length === 1) return { width: artworks[0].width, height: artworks[0].height, panels: [{ artwork: artworks[0], x: 0, y: 0 }] };
  const labelHeight = Math.max(28, artworks[0].height * 0.055);
  const gap = Math.max(12, artworks[0].width * 0.018);
  return {
    width: artworks.length * artworks[0].width + (artworks.length - 1) * gap,
    height: artworks[0].height + labelHeight,
    panels: artworks.map((artwork, index) => ({ artwork, x: index * (artwork.width + gap), y: labelHeight }))
  };
}

function artworkSvg(artwork: Artwork, settings: RenderSettings, prefix: string): string {
  const stroke = settings.border.enabled ? settings.border.color : "none";
  const strokeWidth = settings.border.enabled ? settings.border.width : 0;
  const groups = new Map<string, TilePolygon[]>();
  for (const tile of artwork.tiles) {
    const collection = groups.get(tile.system) ?? [];
    collection.push(tile);
    groups.set(tile.system, collection);
  }
  const defs: string[] = [];
  const content: string[] = [];
  if (artwork.regions) {
    const systems = [...new Set(artwork.regions.map((region) => region.system))];
    for (const system of systems) {
      const maskId = `${prefix}-mask-${system}`;
      const polygons = artwork.regions
        .filter((region) => region.system === system)
        .map((region) => `<polygon points="${region.vertices.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(" ")}" fill="white"/>`)
        .join("");
      defs.push(`<mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${artwork.width}" height="${artwork.height}">${polygons}</mask>`);
    }
    if (settings.mix.feather > 0) {
      defs.push(`<filter id="${prefix}-feather" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${formatNumber(settings.mix.feather)}"/></filter>`);
    }
  }
  for (const [system, tiles] of groups) {
    const mask = artwork.regions ? ` mask="url(#${prefix}-mask-${system})"` : "";
    content.push(`<g data-system="${system}"${mask}>${tiles
      .map(
        (tile) =>
          `<polygon points="${points(tile)}" fill="${color(tile)}" stroke="${stroke}" stroke-width="${formatNumber(strokeWidth)}" stroke-linejoin="round"/>`
      )
      .join("")}</g>`);
  }
  if (artwork.regions && settings.mix.seamWidth > 0) {
    const seamPolygons = artwork.regions
      .map((region) => `<polygon points="${region.vertices.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(" ")}"/>`)
      .join("");
    if (settings.mix.feather > 0) {
      content.push(`<g fill="none" stroke="${settings.mix.seamColor}" stroke-opacity="0.55" stroke-width="${formatNumber(settings.mix.seamWidth + settings.mix.feather)}" filter="url(#${prefix}-feather)">${seamPolygons}</g>`);
    }
    content.push(
      `<g fill="none" stroke="${settings.mix.seamColor}" stroke-width="${formatNumber(settings.mix.seamWidth)}" stroke-linejoin="round">${seamPolygons}</g>`
    );
  }
  return `${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${content.join("")}`;
}

export function buildSvg(artworks: Artwork[], settings: RenderSettings): string {
  const layout = panelLayout(artworks);
  const panels = layout.panels
    .map(({ artwork, x, y }, index) => {
      const label = artworks.length > 1
        ? `<text x="${formatNumber(artwork.width / 2)}" y="${formatNumber(-Math.max(8, artwork.height * 0.016))}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${formatNumber(Math.max(18, artwork.height * 0.026))}" fill="#171813">${escapeXml(artwork.label)}</text>`
        : "";
      return `<g transform="translate(${formatNumber(x)} ${formatNumber(y)})">${label}${artworkSvg(artwork, settings, `panel-${index}`)}</g>`;
    })
    .join("");
  const background = settings.background.transparent
    ? ""
    : `<rect width="100%" height="100%" fill="${settings.background.color}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${formatNumber(layout.width)} ${formatNumber(layout.height)}" width="${formatNumber(layout.width)}" height="${formatNumber(layout.height)}"><metadata>${escapeXml(JSON.stringify({ generator: "Aperiodic Studio", settings }))}</metadata>${background}${panels}</svg>`;
}

function pathPolygon(context: CanvasRenderingContext2D, tile: TilePolygon): void {
  context.beginPath();
  tile.vertices.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
}

export function drawArtworkForExport(context: CanvasRenderingContext2D, artwork: Artwork, settings: RenderSettings): void {
  for (const tile of artwork.tiles) {
    pathPolygon(context, tile);
    context.fillStyle = color(tile);
    context.fill();
    if (settings.border.enabled && settings.border.width > 0) {
      context.strokeStyle = settings.border.color;
      context.lineWidth = settings.border.width;
      context.lineJoin = "round";
      context.stroke();
    }
  }
  if (artwork.regions && settings.mix.seamWidth > 0) {
    context.save();
    context.strokeStyle = settings.mix.seamColor;
    context.lineWidth = settings.mix.seamWidth;
    if (settings.mix.feather > 0) {
      context.shadowColor = settings.mix.seamColor;
      context.shadowBlur = settings.mix.feather * 2;
    }
    for (const region of artwork.regions) {
      pathPolygon(context, { ...artwork.tiles[0], vertices: region.vertices });
      context.stroke();
    }
    context.restore();
  }
}

export function downloadText(contents: string, filename: string, type: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function downloadSvg(artworks: Artwork[], settings: RenderSettings, filename = "aperiodic-art.svg"): void {
  downloadText(buildSvg(artworks, settings), filename, "image/svg+xml");
}

export async function downloadPng(
  artworks: Artwork[],
  settings: RenderSettings,
  outputWidth: number,
  filename = "aperiodic-art.png"
): Promise<void> {
  const layout = panelLayout(artworks);
  const scale = Math.min(8192, Math.max(128, outputWidth)) / layout.width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("PNG export is unavailable in this browser.");
  context.scale(scale, scale);
  if (!settings.background.transparent) {
    context.fillStyle = settings.background.color;
    context.fillRect(0, 0, layout.width, layout.height);
  }
  for (const { artwork, x, y } of layout.panels) {
    context.save();
    context.translate(x, y);
    if (artworks.length > 1) {
      context.fillStyle = "#171813";
      context.font = `${Math.max(18, artwork.height * 0.026)}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.fillText(artwork.label, artwork.width / 2, -Math.max(8, artwork.height * 0.016));
    }
    drawArtworkForExport(context, artwork, settings);
    context.restore();
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("PNG encoding failed."))), "image/png")
  );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
