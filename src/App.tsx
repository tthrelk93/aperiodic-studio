import { useEffect, useMemo, useRef, useState } from "react";
import CanvasView from "./components/CanvasView";
import Controls from "./components/Controls";
import UploadScreen from "./components/UploadScreen";
import { downloadPng, downloadSvg } from "./core/export";
import { decodeUpload, fileFromClipboard, type DecodedUpload } from "./core/image";
import {
  DEFAULT_SETTINGS,
  type Artwork,
  type Camera,
  type RenderSettings,
  type WorkerRequest,
  type WorkerResponse
} from "./core/types";

const STORAGE_KEY = "aperiodic-studio-settings-v1";

function loadSettings(): RenderSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<RenderSettings> | null;
    if (!stored) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      phase: { ...DEFAULT_SETTINGS.phase, ...stored.phase },
      border: { ...DEFAULT_SETTINGS.border, ...stored.border },
      background: { ...DEFAULT_SETTINGS.background, ...stored.background },
      mix: { ...DEFAULT_SETTINGS.mix, ...stored.mix }
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [upload, setUpload] = useState<DecodedUpload>();
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [camera, setCamera] = useState<Camera>({ zoom: 1, pan: { x: 0, y: 0 } });
  const [showOriginal, setShowOriginal] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [elapsed, setElapsed] = useState<number>();
  const [exportWidth, setExportWidth] = useState(2400);
  const [exportTarget, setExportTarget] = useState("composition");
  const fileInput = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | undefined>(undefined);
  const requestCounter = useRef(0);
  const latestRequest = useRef(0);

  useEffect(() => {
    const instance = new Worker(new URL("./worker/tiling.worker.ts", import.meta.url), { type: "module" });
    worker.current = instance;
    instance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.type === "image-ready") {
        setImageReady(true);
      } else if (response.type === "result" && response.requestId === latestRequest.current) {
        setArtworks(response.artworks);
        setElapsed(response.elapsedMs);
        setBusy(false);
        setError(undefined);
      } else if (response.type === "error" && (!response.requestId || response.requestId === latestRequest.current)) {
        setBusy(false);
        setError(response.message);
      }
    };
    return () => instance.terminate();
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!imageReady || !worker.current) return;
    setBusy(true);
    const timeout = window.setTimeout(() => {
      const requestId = ++requestCounter.current;
      latestRequest.current = requestId;
      worker.current?.postMessage({ type: "generate", requestId, settings } satisfies WorkerRequest);
    }, 180);
    return () => window.clearTimeout(timeout);
  }, [settings, imageReady]);

  useEffect(() => {
    const paste = (event: ClipboardEvent) => {
      const file = event.clipboardData && fileFromClipboard(event.clipboardData.items);
      if (file) void handleFile(file);
    };
    window.addEventListener("paste", paste);
    return () => window.removeEventListener("paste", paste);
  });

  useEffect(() => () => {
    if (upload?.previewUrl) URL.revokeObjectURL(upload.previewUrl);
  }, [upload?.previewUrl]);

  const handleFile = async (file: File) => {
    setError(undefined);
    setBusy(true);
    setImageReady(false);
    try {
      const decoded = await decodeUpload(file);
      setUpload(decoded);
      setArtworks([]);
      setCamera({ zoom: 1, pan: { x: 0, y: 0 } });
      setExportWidth(Math.min(8192, decoded.image.width));
      worker.current?.postMessage(
        { type: "set-image", image: decoded.image } satisfies WorkerRequest,
        [decoded.image.data.buffer]
      );
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "The image could not be opened.");
    }
  };

  const chosenArtworks = useMemo(() => {
    if (exportTarget === "composition") return artworks;
    return artworks.filter((artwork) => artwork.id === exportTarget);
  }, [artworks, exportTarget]);

  const totalTiles = artworks.reduce((sum, artwork) => sum + artwork.tiles.length, 0);
  const zoomPercent = Math.round(camera.zoom * 100);

  if (!upload) {
    return (
      <>
        <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(event) => event.target.files?.[0] && void handleFile(event.target.files[0])}/>
        <UploadScreen onChoose={() => fileInput.current?.click()} onFile={(file) => void handleFile(file)} error={error}/>
      </>
    );
  }

  return (
    <div
      className="app-shell"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        const file = event.dataTransfer.files[0];
        if (file) void handleFile(file);
      }}
    >
      <input ref={fileInput} hidden type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" onChange={(event) => event.target.files?.[0] && void handleFile(event.target.files[0])}/>
      <header className="app-header">
        <div className="app-brand"><div className="brand-mark small"><span/><span/><span/></div><div><strong>Aperiodic Studio</strong><small>Image tiling instrument</small></div></div>
        <div className="image-meta"><strong>{upload.originalWidth} × {upload.originalHeight}</strong><span>{upload.wasDownsampled ? "25 MP working copy" : "Local working copy"}</span></div>
        <div className="header-actions">
          <button type="button" className={showOriginal ? "active" : ""} onClick={() => setShowOriginal((value) => !value)}>{showOriginal ? "Showing original" : "Show original"}</button>
          <button type="button" onClick={() => fileInput.current?.click()}>Replace image</button>
        </div>
      </header>

      <Controls settings={settings} onChange={setSettings} tileCount={artworks.length === 1 ? totalTiles : undefined}/>

      <main className={`workspace mode-${settings.mode}`}>
        <div className={`preview-grid count-${artworks.length || 1}`}>
          {(artworks.length ? artworks : [undefined]).map((artwork, index) => (
            <div className="preview-panel" key={artwork?.id ?? index}>
              {artworks.length > 1 && <div className="panel-label"><span>{String(index + 1).padStart(2, "0")}</span>{artwork?.label}</div>}
              <CanvasView artwork={artwork} settings={settings} camera={camera} onCameraChange={setCamera} originalUrl={upload.previewUrl} showOriginal={showOriginal} busy={busy}/>
            </div>
          ))}
        </div>
        <div className="workspace-toolbar">
          <div className="zoom-control">
            <button type="button" onClick={() => setCamera((value) => ({ ...value, zoom: Math.max(0.25, value.zoom / 1.25) }))} aria-label="Zoom out">−</button>
            <button type="button" className="zoom-value" onClick={() => setCamera({ zoom: 1, pan: { x: 0, y: 0 } })}>{zoomPercent}%</button>
            <button type="button" onClick={() => setCamera((value) => ({ ...value, zoom: Math.min(16, value.zoom * 1.25) }))} aria-label="Zoom in">+</button>
          </div>
          <span className="render-stat">{busy ? "Generating…" : elapsed !== undefined ? `${totalTiles.toLocaleString()} tiles · ${(elapsed / 1000).toFixed(2)}s` : "Waiting for geometry"}</span>
        </div>
      </main>

      <aside className="export-bar">
        <div><p>Export</p><span>Vector geometry or a shareable raster</span></div>
        {artworks.length > 1 && (
          <label><span>Output</span><select value={exportTarget} onChange={(event) => setExportTarget(event.target.value)}><option value="composition">Comparison grid</option>{artworks.map((artwork) => <option value={artwork.id} key={artwork.id}>{artwork.label}</option>)}</select></label>
        )}
        <label><span>PNG width</span><input type="number" min="128" max="8192" value={exportWidth} onChange={(event) => setExportWidth(Math.min(8192, Math.max(128, Number(event.target.value))))}/></label>
        <button type="button" disabled={!chosenArtworks.length || busy} onClick={() => downloadSvg(chosenArtworks, settings)}>SVG <span>↗</span></button>
        <button type="button" className="export-primary" disabled={!chosenArtworks.length || busy} onClick={() => void downloadPng(chosenArtworks, settings, exportWidth).catch((caught) => setError(caught instanceof Error ? caught.message : "Export failed."))}>PNG <span>↓</span></button>
      </aside>

      {error && <div className="toast" role="alert"><span>{error}</span><button type="button" onClick={() => setError(undefined)}>×</button></div>}
    </div>
  );
}

export default App;
