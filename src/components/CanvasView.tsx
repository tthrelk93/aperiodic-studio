import { useEffect, useMemo, useRef } from "react";
import type {
  Artwork,
  ArtworkLayer,
  Camera,
  DepthAnalysis,
  PreviewMode,
  RasterMask,
  RenderSettings,
  ScalarField,
  TilePolygon
} from "../core/types";

interface CanvasViewProps {
  artwork?: Artwork;
  masks: RasterMask[];
  analysis?: DepthAnalysis;
  settings: RenderSettings;
  camera: Camera;
  onCameraChange: (camera: Camera) => void;
  originalUrl?: string;
  previewMode: PreviewMode;
  busy: boolean;
}

function rgba(fill: TilePolygon["fill"]): string {
  return `rgba(${fill.r}, ${fill.g}, ${fill.b}, ${fill.a})`;
}

function checkerboard(context: CanvasRenderingContext2D, width: number, height: number): void {
  context.fillStyle = "#dddcd4";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#c8c7bf";
  const size = 12;
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      if ((x / size + y / size) % 2 === 0) context.fillRect(x, y, size, size);
    }
  }
}

function pathPolygon(context: CanvasRenderingContext2D, vertices: TilePolygon["vertices"]): void {
  context.beginPath();
  vertices.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
}

function drawLayer(
  context: CanvasRenderingContext2D,
  layer: ArtworkLayer,
  settings: RenderSettings,
  left: number,
  top: number,
  zoom: number
): void {
  context.save();
  context.translate(left, top);
  context.scale(zoom, zoom);
  context.lineJoin = "round";
  for (const tile of layer.tiles) {
    pathPolygon(context, tile.vertices);
    context.fillStyle = rgba(tile.fill);
    context.fill();
    if (settings.border.enabled && settings.border.width > 0) {
      context.strokeStyle = settings.border.color;
      context.lineWidth = settings.border.width;
      context.stroke();
    }
  }
  context.restore();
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

function fieldCanvas(field: ScalarField, mode: "depth" | "scale" | "subject"): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = field.width;
  canvas.height = field.height;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const pixels = new Uint8ClampedArray(field.width * field.height * 4);
  for (let index = 0; index < field.data.length; index += 1) {
    const value = field.data[index] / 255;
    if (mode === "scale") {
      pixels[index * 4] = Math.round(70 + value * 185);
      pixels[index * 4 + 1] = Math.round(130 + (1 - Math.abs(value - 0.5) * 2) * 100);
      pixels[index * 4 + 2] = Math.round(245 - value * 190);
    } else {
      pixels[index * 4] = field.data[index];
      pixels[index * 4 + 1] = field.data[index];
      pixels[index * 4 + 2] = field.data[index];
    }
    pixels[index * 4 + 3] = 255;
  }
  context.putImageData(new ImageData(pixels, field.width, field.height), 0, 0);
  return canvas;
}

export default function CanvasView({
  artwork,
  masks,
  analysis,
  settings,
  camera,
  onCameraChange,
  originalUrl,
  previewMode,
  busy
}: CanvasViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const originalRef = useRef<HTMLImageElement | undefined>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | undefined>(undefined);
  const pinchStart = useRef<{ distance: number; zoom: number } | undefined>(undefined);

  const maskCanvases = useMemo(
    () => new Map(masks.map((mask) => [mask.id, maskCanvas(mask)])),
    [masks]
  );
  const previewCanvas = useMemo(() => {
    if (!analysis) return undefined;
    if (previewMode === "depth") return fieldCanvas(analysis.effectiveDepth, "depth");
    if (previewMode === "scale") return fieldCanvas(analysis.scaleField, "scale");
    if (previewMode === "subject" && analysis.subject) return fieldCanvas(analysis.subject, "subject");
    return undefined;
  }, [analysis, previewMode]);

  useEffect(() => {
    if (!originalUrl) {
      originalRef.current = undefined;
      return;
    }
    const image = new Image();
    image.src = originalUrl;
    image.onload = () => {
      originalRef.current = image;
      window.dispatchEvent(new Event("aperiodic-redraw"));
    };
  }, [originalUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || !artwork) return;
    const draw = () => {
      const rect = container.getBoundingClientRect();
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      canvas.style.width = `${rect.width}px`;
      canvas.style.height = `${rect.height}px`;
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      context.fillStyle = "#24251f";
      context.fillRect(0, 0, rect.width, rect.height);
      const fit = Math.min((rect.width - 40) / artwork.width, (rect.height - 40) / artwork.height);
      const zoom = fit * camera.zoom;
      const screenWidth = artwork.width * zoom;
      const screenHeight = artwork.height * zoom;
      const left = rect.width / 2 + camera.pan.x - screenWidth / 2;
      const top = rect.height / 2 + camera.pan.y - screenHeight / 2;
      context.save();
      context.beginPath();
      context.rect(left, top, screenWidth, screenHeight);
      context.clip();
      if (settings.background.transparent) checkerboard(context, rect.width, rect.height);
      else {
        context.fillStyle = settings.background.color;
        context.fillRect(left, top, screenWidth, screenHeight);
      }

      if (previewMode === "original" && originalRef.current) {
        context.drawImage(originalRef.current, left, top, screenWidth, screenHeight);
      } else if ((previewMode === "depth" || previewMode === "scale" || previewMode === "subject") && previewCanvas) {
        context.imageSmoothingEnabled = true;
        context.drawImage(previewCanvas, left, top, screenWidth, screenHeight);
      } else if (previewMode === "subject" && !previewCanvas) {
        context.fillStyle = "#11120f";
        context.fillRect(left, top, screenWidth, screenHeight);
      } else {
        for (const layer of artwork.layers) {
          const mask = layer.maskId ? maskCanvases.get(layer.maskId) : undefined;
          if (!mask) {
            drawLayer(context, layer, settings, left, top, zoom);
            continue;
          }
          const layerCanvas = document.createElement("canvas");
          layerCanvas.width = canvas.width;
          layerCanvas.height = canvas.height;
          const layerContext = layerCanvas.getContext("2d");
          if (!layerContext) continue;
          layerContext.setTransform(ratio, 0, 0, ratio, 0, 0);
          drawLayer(layerContext, layer, settings, left, top, zoom);
          layerContext.globalCompositeOperation = "destination-in";
          layerContext.imageSmoothingEnabled = true;
          layerContext.drawImage(mask, left, top, screenWidth, screenHeight);
          context.drawImage(layerCanvas, 0, 0, rect.width, rect.height);
        }
        if (artwork.regions && settings.mix.seamWidth > 0) {
          context.save();
          context.translate(left, top);
          context.scale(zoom, zoom);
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
      }
      context.restore();
      context.strokeStyle = "rgba(255,255,255,.2)";
      context.lineWidth = 1;
      context.strokeRect(Math.round(left) + 0.5, Math.round(top) + 0.5, Math.round(screenWidth), Math.round(screenHeight));
    };
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    window.addEventListener("aperiodic-redraw", draw);
    draw();
    return () => {
      observer.disconnect();
      window.removeEventListener("aperiodic-redraw", draw);
    };
  }, [artwork, camera, maskCanvases, previewCanvas, previewMode, settings]);

  const handlePointerDown = (event: React.PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragStart.current = { x: event.clientX, y: event.clientY, panX: camera.pan.x, panY: camera.pan.y };
    if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()];
      pinchStart.current = { distance: Math.hypot(first.x - second.x, first.y - second.y), zoom: camera.zoom };
    }
  };

  const handlePointerMove = (event: React.PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinchStart.current) {
      const [first, second] = [...pointers.current.values()];
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      onCameraChange({ ...camera, zoom: Math.min(16, Math.max(0.25, pinchStart.current.zoom * (distance / pinchStart.current.distance))) });
    } else if (dragStart.current) {
      onCameraChange({
        ...camera,
        pan: {
          x: dragStart.current.panX + event.clientX - dragStart.current.x,
          y: dragStart.current.panY + event.clientY - dragStart.current.y
        }
      });
    }
  };

  const handlePointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    dragStart.current = undefined;
    pinchStart.current = undefined;
  };

  const handleWheel = (event: React.WheelEvent) => {
    event.preventDefault();
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const factor = Math.exp(-event.deltaY * 0.0015);
    const nextZoom = Math.min(16, Math.max(0.25, camera.zoom * factor));
    const applied = nextZoom / camera.zoom;
    const cursorX = event.clientX - rect.left - rect.width / 2;
    const cursorY = event.clientY - rect.top - rect.height / 2;
    onCameraChange({
      zoom: nextZoom,
      pan: {
        x: cursorX - (cursorX - camera.pan.x) * applied,
        y: cursorY - (cursorY - camera.pan.y) * applied
      }
    });
  };

  return (
    <div className="canvas-shell" ref={containerRef} data-testid="canvas-shell">
      <canvas
        ref={canvasRef}
        aria-label={`${previewMode === "mosaic" ? artwork?.label ?? "Aperiodic" : previewMode} preview`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
      />
      {busy && <div className="rendering-pill"><span /> Rebuilding tiles</div>}
      {!artwork && <div className="empty-canvas">Preparing canvas…</div>}
    </div>
  );
}
