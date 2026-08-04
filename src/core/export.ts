import { formatNumber } from "./math";
import type { Artwork, ArtworkLayer, RasterMask, RenderSettings, TilePolygon } from "./types";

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

function layerSvg(layer: ArtworkLayer, settings: RenderSettings, maskId?: string): string {
  const stroke = settings.border.enabled ? settings.border.color : "none";
  const strokeWidth = settings.border.enabled ? settings.border.width : 0;
  const mask = maskId ? ` mask="url(#${maskId})"` : "";
  return `<g data-layer="${escapeXml(layer.id)}" data-scale="${formatNumber(layer.scale)}"${mask}>${layer.tiles
    .map(
      (tile) =>
        `<polygon data-system="${tile.system}" points="${points(tile)}" fill="${color(tile)}" stroke="${stroke}" stroke-width="${formatNumber(strokeWidth)}" stroke-linejoin="round"/>`
    )
    .join("")}</g>`;
}

function artworkSvg(
  artwork: Artwork,
  settings: RenderSettings,
  prefix: string,
  maskDataUrls: ReadonlyMap<string, string>
): string {
  const defs: string[] = [];
  const content: string[] = [];
  for (const layer of artwork.layers) {
    let maskId: string | undefined;
    if (layer.maskId) {
      const source = maskDataUrls.get(layer.maskId);
      if (source) {
        maskId = `${prefix}-${layer.maskId}`;
        defs.push(
          `<mask id="${maskId}" maskUnits="userSpaceOnUse" x="0" y="0" width="${formatNumber(artwork.width)}" height="${formatNumber(artwork.height)}" style="mask-type:alpha"><image href="${source}" x="0" y="0" width="${formatNumber(artwork.width)}" height="${formatNumber(artwork.height)}" preserveAspectRatio="none"/></mask>`
        );
      }
    }
    content.push(layerSvg(layer, settings, maskId));
  }
  if (artwork.regions && settings.mix.seamWidth > 0) {
    const seamPolygons = artwork.regions
      .map((region) => `<polygon points="${region.vertices.map((point) => `${formatNumber(point.x)},${formatNumber(point.y)}`).join(" ")}"/>`)
      .join("");
    if (settings.mix.feather > 0) {
      const filterId = `${prefix}-feather`;
      defs.push(`<filter id="${filterId}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="${formatNumber(settings.mix.feather)}"/></filter>`);
      content.push(`<g fill="none" stroke="${settings.mix.seamColor}" stroke-opacity="0.55" stroke-width="${formatNumber(settings.mix.seamWidth + settings.mix.feather)}" filter="url(#${filterId})">${seamPolygons}</g>`);
    }
    content.push(
      `<g fill="none" stroke="${settings.mix.seamColor}" stroke-width="${formatNumber(settings.mix.seamWidth)}" stroke-linejoin="round">${seamPolygons}</g>`
    );
  }
  return `${defs.length ? `<defs>${defs.join("")}</defs>` : ""}${content.join("")}`;
}

export function buildSvg(
  artworks: Artwork[],
  settings: RenderSettings,
  maskDataUrls: ReadonlyMap<string, string> = new Map()
): string {
  const layout = panelLayout(artworks);
  const panels = layout.panels
    .map(({ artwork, x, y }, index) => {
      const label = artworks.length > 1
        ? `<text x="${formatNumber(artwork.width / 2)}" y="${formatNumber(-Math.max(8, artwork.height * 0.016))}" text-anchor="middle" font-family="system-ui, sans-serif" font-size="${formatNumber(Math.max(18, artwork.height * 0.026))}" fill="#171813">${escapeXml(artwork.label)}</text>`
        : "";
      return `<g transform="translate(${formatNumber(x)} ${formatNumber(y)})">${label}${artworkSvg(artwork, settings, `panel-${index}`, maskDataUrls)}</g>`;
    })
    .join("");
  const background = settings.background.transparent
    ? ""
    : `<rect width="100%" height="100%" fill="${settings.background.color}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${formatNumber(layout.width)} ${formatNumber(layout.height)}" width="${formatNumber(layout.width)}" height="${formatNumber(layout.height)}"><metadata>${escapeXml(JSON.stringify({ generator: "Aperiodic Studio", settings }))}</metadata>${background}${panels}</svg>`;
}

function pathPolygon(context: CanvasRenderingContext2D, vertices: TilePolygon["vertices"]): void {
  context.beginPath();
  vertices.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
}

function drawTiles(context: CanvasRenderingContext2D, layer: ArtworkLayer, settings: RenderSettings): void {
  context.lineJoin = "round";
  for (const tile of layer.tiles) {
    pathPolygon(context, tile.vertices);
    context.fillStyle = color(tile);
    context.fill();
    if (settings.border.enabled && settings.border.width > 0) {
      context.strokeStyle = settings.border.color;
      context.lineWidth = settings.border.width;
      context.stroke();
    }
  }
}

function maskCanvas(mask: RasterMask): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = mask.width;
  canvas.height = mask.height;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const pixels = new Uint8ClampedArray(mask.width * mask.height * 4);
  for (let index = 0; index < mask.alpha.length; index += 1) {
    pixels[index * 4] = 255;
    pixels[index * 4 + 1] = 255;
    pixels[index * 4 + 2] = 255;
    pixels[index * 4 + 3] = mask.alpha[index];
  }
  context.putImageData(new ImageData(pixels, mask.width, mask.height), 0, 0);
  return canvas;
}

function maskDataUrls(masks: RasterMask[]): Map<string, string> {
  return new Map(masks.map((mask) => [mask.id, maskCanvas(mask).toDataURL("image/png")]));
}

function renderArtwork(
  artwork: Artwork,
  settings: RenderSettings,
  masks: ReadonlyMap<string, HTMLCanvasElement>,
  scale: number
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(artwork.width * scale));
  canvas.height = Math.max(1, Math.round(artwork.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  for (const layer of artwork.layers) {
    const layerCanvas = document.createElement("canvas");
    layerCanvas.width = canvas.width;
    layerCanvas.height = canvas.height;
    const layerContext = layerCanvas.getContext("2d");
    if (!layerContext) continue;
    layerContext.scale(scale, scale);
    drawTiles(layerContext, layer, settings);
    if (layer.maskId) {
      const mask = masks.get(layer.maskId);
      if (mask) {
        layerContext.setTransform(1, 0, 0, 1, 0, 0);
        layerContext.globalCompositeOperation = "destination-in";
        layerContext.imageSmoothingEnabled = true;
        layerContext.drawImage(mask, 0, 0, layerCanvas.width, layerCanvas.height);
      }
    }
    context.drawImage(layerCanvas, 0, 0);
  }
  if (artwork.regions && settings.mix.seamWidth > 0) {
    context.save();
    context.scale(scale, scale);
    context.strokeStyle = settings.mix.seamColor;
    context.lineWidth = settings.mix.seamWidth;
    if (settings.mix.feather > 0) {
      context.shadowColor = settings.mix.seamColor;
      context.shadowBlur = settings.mix.feather * 2;
    }
    for (const region of artwork.regions) {
      pathPolygon(context, region.vertices);
      context.stroke();
    }
    context.restore();
  }
  return canvas;
}

export function downloadText(contents: string, filename: string, type: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([contents], { type }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export async function downloadSvg(
  artworks: Artwork[],
  masks: RasterMask[],
  settings: RenderSettings,
  filename = "aperiodic-art.svg"
): Promise<void> {
  downloadText(buildSvg(artworks, settings, maskDataUrls(masks)), filename, "image/svg+xml");
}

export async function downloadPng(
  artworks: Artwork[],
  masks: RasterMask[],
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
  if (!settings.background.transparent) {
    context.fillStyle = settings.background.color;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  const maskCanvases = new Map(masks.map((mask) => [mask.id, maskCanvas(mask)]));
  for (const { artwork, x, y } of layout.panels) {
    if (artworks.length > 1) {
      context.fillStyle = "#171813";
      context.font = `${Math.max(18, artwork.height * 0.026) * scale}px system-ui, sans-serif`;
      context.textAlign = "center";
      context.fillText(artwork.label, (x + artwork.width / 2) * scale, (y - Math.max(8, artwork.height * 0.016)) * scale);
    }
    context.drawImage(renderArtwork(artwork, settings, maskCanvases, scale), Math.round(x * scale), Math.round(y * scale));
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
