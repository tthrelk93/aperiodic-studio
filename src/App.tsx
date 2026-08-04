import { useEffect, useMemo, useRef, useState } from "react";
import CanvasView from "./components/CanvasView";
import Controls from "./components/Controls";
import DepthEditor from "./components/DepthEditor";
import UploadScreen from "./components/UploadScreen";
import { downloadPng, downloadSvg } from "./core/export";
import { decodeUpload, fileFromClipboard, type DecodedUpload } from "./core/image";
import {
  DEFAULT_SETTINGS,
  type AnalysisTask,
  type AnalysisWorkerRequest,
  type AnalysisWorkerResponse,
  type Artwork,
  type Camera,
  type DepthAnalysis,
  type DepthBrushStroke,
  type PreviewMode,
  type RasterMask,
  type RenderSettings,
  type WorkerRequest,
  type WorkerResponse
} from "./core/types";

const STORAGE_KEY = "aperiodic-studio-settings-v2";
const LEGACY_STORAGE_KEY = "aperiodic-studio-settings-v1";
const MODEL_CONSENT_KEYS: Record<AnalysisTask, string> = {
  depth: "aperiodic-studio-depth-model-consent",
  subject: "aperiodic-studio-subject-model-consent"
};
const MOCK_ANALYSIS = ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
  new URLSearchParams(window.location.search).has("mockDepth");

function loadSettings(): RenderSettings {
  try {
    const serialized = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY) ?? "null";
    const stored = JSON.parse(serialized) as Partial<RenderSettings> | null;
    if (!stored) return DEFAULT_SETTINGS;
    return {
      ...DEFAULT_SETTINGS,
      ...stored,
      phase: { ...DEFAULT_SETTINGS.phase, ...stored.phase },
      border: { ...DEFAULT_SETTINGS.border, ...stored.border },
      background: { ...DEFAULT_SETTINGS.background, ...stored.background },
      mix: { ...DEFAULT_SETTINGS.mix, ...stored.mix },
      depth: { ...DEFAULT_SETTINGS.depth, ...stored.depth }
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function artworkTileCount(artwork: Artwork): number {
  return artwork.layers.reduce((sum, layer) => sum + layer.tiles.length, 0);
}

function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [upload, setUpload] = useState<DecodedUpload>();
  const [artworks, setArtworks] = useState<Artwork[]>([]);
  const [masks, setMasks] = useState<RasterMask[]>([]);
  const [analysis, setAnalysis] = useState<DepthAnalysis>();
  const [strokes, setStrokes] = useState<DepthBrushStroke[]>([]);
  const [camera, setCamera] = useState<Camera>({ zoom: 1, pan: { x: 0, y: 0 } });
  const [previewMode, setPreviewMode] = useState<PreviewMode>("mosaic");
  const [editorOpen, setEditorOpen] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [analysisImageReady, setAnalysisImageReady] = useState(false);
  const [depthEstimated, setDepthEstimated] = useState(false);
  const [subjectEstimated, setSubjectEstimated] = useState(false);
  const [analysisBusy, setAnalysisBusy] = useState(false);
  const [analysisStatus, setAnalysisStatus] = useState<string>();
  const [downloadPrompt, setDownloadPrompt] = useState<AnalysisTask>();
  const [maskRevision, setMaskRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [elapsed, setElapsed] = useState<number>();
  const [exportWidth, setExportWidth] = useState(2400);
  const [exportTarget, setExportTarget] = useState("composition");
  const fileInput = useRef<HTMLInputElement>(null);
  const worker = useRef<Worker | undefined>(undefined);
  const analysisWorker = useRef<Worker | undefined>(undefined);
  const requestCounter = useRef(0);
  const latestRequest = useRef(0);
  const analysisRequestCounter = useRef(0);
  const latestAnalysisRequest = useRef(0);
  const imageId = useRef(0);
  const settingsRef = useRef(settings);
  const strokesRef = useRef(strokes);
  const lastAnalysisKey = useRef("");

  settingsRef.current = settings;
  strokesRef.current = strokes;

  const requestAnalysis = (type: "analyze-depth" | "analyze-subject" | "compose") => {
    if (!analysisWorker.current || !analysisImageReady) return;
    const requestId = ++analysisRequestCounter.current;
    latestAnalysisRequest.current = requestId;
    setAnalysisBusy(true);
    if (type === "analyze-depth") setAnalysisStatus("Preparing depth model…");
    else if (type === "analyze-subject") setAnalysisStatus("Preparing subject model…");
    analysisWorker.current.postMessage({
      type,
      imageId: imageId.current,
      requestId,
      settings: settingsRef.current.depth,
      strokes: strokesRef.current
    } satisfies AnalysisWorkerRequest);
  };

  useEffect(() => {
    const tilingInstance = new Worker(new URL("./worker/tiling.worker.ts", import.meta.url), { type: "module" });
    worker.current = tilingInstance;
    tilingInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (response.type === "image-ready") {
        setImageReady(true);
      } else if (response.type === "depth-ready") {
        setMaskRevision((value) => value + 1);
      } else if (response.type === "result" && response.requestId === latestRequest.current) {
        setArtworks(response.artworks);
        setElapsed(response.elapsedMs);
        setBusy(false);
      } else if (response.type === "error" && (!response.requestId || response.requestId === latestRequest.current)) {
        setBusy(false);
        setError(response.message);
      }
    };

    const analysisInstance = new Worker(new URL("./worker/analysis.worker.ts", import.meta.url), { type: "module" });
    analysisWorker.current = analysisInstance;
    analysisInstance.onmessage = (event: MessageEvent<AnalysisWorkerResponse>) => {
      const response = event.data;
      if (response.imageId !== imageId.current) return;
      if (response.type === "image-ready") {
        setAnalysisImageReady(true);
        return;
      }
      if (response.type === "progress") {
        if (response.requestId === latestAnalysisRequest.current) setAnalysisStatus(response.message);
        return;
      }
      if (response.type === "result" && response.requestId === latestAnalysisRequest.current) {
        setAnalysis(response.analysis);
        setMasks(response.analysis.masks);
        if (response.completed === "depth") setDepthEstimated(true);
        if (response.completed === "subject") setSubjectEstimated(true);
        setAnalysisBusy(false);
        setAnalysisStatus(`${response.completed === "subject" ? "Subject" : "Depth"} map ready · ${(response.elapsedMs / 1000).toFixed(2)}s`);
        if (settingsRef.current.depth.enabled) {
          worker.current?.postMessage({ type: "set-depth", masks: response.analysis.masks } satisfies WorkerRequest);
        }
        return;
      }
      if (response.type === "error" && (!response.requestId || response.requestId === latestAnalysisRequest.current)) {
        setAnalysisBusy(false);
        lastAnalysisKey.current = "";
        setAnalysisStatus(response.message);
        setError(response.message);
        if (response.task === "depth") {
          setSettings((value) => ({ ...value, depth: { ...value.depth, enabled: false } }));
        } else if (response.task === "subject") {
          setSettings((value) => ({ ...value, depth: { ...value.depth, subjectEnabled: false } }));
        }
      }
    };
    return () => {
      tilingInstance.terminate();
      analysisInstance.terminate();
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  useEffect(() => {
    if (!settings.depth.enabled) {
      if (masks.length > 0) worker.current?.postMessage({ type: "set-depth", masks: [] } satisfies WorkerRequest);
      setPreviewMode((value) => value === "original" || value === "mosaic" ? value : "mosaic");
      return;
    }
    if (!analysisImageReady || analysisBusy) return;
    if (!depthEstimated) {
      requestAnalysis("analyze-depth");
      return;
    }
    if (settings.depth.subjectEnabled && !subjectEstimated) {
      requestAnalysis("analyze-subject");
      return;
    }
    const key = JSON.stringify({ imageId: imageId.current, settings: settings.depth, strokes });
    if (key === lastAnalysisKey.current) return;
    const timeout = window.setTimeout(() => {
      lastAnalysisKey.current = key;
      requestAnalysis("compose");
    }, 120);
    return () => window.clearTimeout(timeout);
  }, [analysisBusy, analysisImageReady, depthEstimated, settings.depth, strokes, subjectEstimated]);

  useEffect(() => {
    if (!imageReady || !worker.current) return;
    if (settings.depth.enabled && !analysis) return;
    setBusy(true);
    const timeout = window.setTimeout(() => {
      const requestId = ++requestCounter.current;
      latestRequest.current = requestId;
      worker.current?.postMessage({ type: "generate", requestId, settings } satisfies WorkerRequest);
    }, 180);
    return () => window.clearTimeout(timeout);
  }, [analysis, imageReady, maskRevision, settings]);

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
    setAnalysisImageReady(false);
    try {
      const decoded = await decodeUpload(file);
      imageId.current += 1;
      setUpload(decoded);
      setArtworks([]);
      setMasks([]);
      setAnalysis(undefined);
      setStrokes([]);
      setDepthEstimated(false);
      setSubjectEstimated(false);
      setAnalysisBusy(false);
      setAnalysisStatus(undefined);
      lastAnalysisKey.current = "";
      setCamera({ zoom: 1, pan: { x: 0, y: 0 } });
      setPreviewMode("mosaic");
      setExportWidth(Math.min(8192, decoded.image.width));
      analysisWorker.current?.postMessage(
        { type: "set-image", imageId: imageId.current, image: decoded.analysisImage, mock: MOCK_ANALYSIS } satisfies AnalysisWorkerRequest,
        [decoded.analysisImage.data.buffer]
      );
      worker.current?.postMessage(
        { type: "set-image", image: decoded.image } satisfies WorkerRequest,
        [decoded.image.data.buffer]
      );
    } catch (caught) {
      setBusy(false);
      setError(caught instanceof Error ? caught.message : "The image could not be opened.");
    }
  };

  const toggleDepth = (enabled: boolean) => {
    if (!enabled) {
      setSettings((value) => ({ ...value, depth: { ...value.depth, enabled: false } }));
      setMasks([]);
      worker.current?.postMessage({ type: "set-depth", masks: [] } satisfies WorkerRequest);
      return;
    }
    if (!depthEstimated && !localStorage.getItem(MODEL_CONSENT_KEYS.depth)) {
      setDownloadPrompt("depth");
      return;
    }
    if (depthEstimated && analysis) {
      setMasks(analysis.masks);
      worker.current?.postMessage({ type: "set-depth", masks: analysis.masks } satisfies WorkerRequest);
    }
    setSettings((value) => ({ ...value, depth: { ...value.depth, enabled: true } }));
  };

  const toggleSubject = (enabled: boolean) => {
    if (!enabled) {
      setSettings((value) => ({ ...value, depth: { ...value.depth, subjectEnabled: false } }));
      return;
    }
    if (!subjectEstimated && !localStorage.getItem(MODEL_CONSENT_KEYS.subject)) {
      setDownloadPrompt("subject");
      return;
    }
    setSettings((value) => ({ ...value, depth: { ...value.depth, subjectEnabled: true } }));
  };

  const chosenArtworks = useMemo(() => {
    if (exportTarget === "composition") return artworks;
    return artworks.filter((artwork) => artwork.id === exportTarget);
  }, [artworks, exportTarget]);

  const totalTiles = artworks.reduce((sum, artwork) => sum + artworkTileCount(artwork), 0);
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
        <div className="preview-selector">
          <label htmlFor="preview-mode">Preview</label>
          <select id="preview-mode" value={previewMode} onChange={(event) => setPreviewMode(event.target.value as PreviewMode)}>
            <option value="mosaic">Mosaic</option>
            <option value="original">Original</option>
            {settings.depth.enabled && <option value="depth">Depth map</option>}
            {settings.depth.enabled && <option value="scale">Effective scale</option>}
            {settings.depth.enabled && subjectEstimated && <option value="subject">Subject mask</option>}
          </select>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => fileInput.current?.click()}>Replace image</button>
        </div>
      </header>

      <Controls
        settings={settings}
        onChange={setSettings}
        tileCount={artworks.length === 1 ? totalTiles : undefined}
        depthReady={depthEstimated}
        subjectReady={subjectEstimated}
        analysisStatus={analysisStatus}
        onDepthToggle={toggleDepth}
        onSubjectToggle={toggleSubject}
        onEditDepth={() => setEditorOpen(true)}
      />

      <main className={`workspace mode-${settings.mode}`}>
        <div className={`preview-grid count-${artworks.length || 1}`}>
          {(artworks.length ? artworks : [undefined]).map((artwork, index) => (
            <div className="preview-panel" key={artwork?.id ?? index}>
              {artworks.length > 1 && <div className="panel-label"><span>{String(index + 1).padStart(2, "0")}</span>{artwork?.label}</div>}
              <CanvasView artwork={artwork} masks={masks} analysis={analysis} settings={settings} camera={camera} onCameraChange={setCamera} originalUrl={upload.previewUrl} previewMode={previewMode} busy={busy}/>
            </div>
          ))}
        </div>
        <div className="workspace-toolbar">
          <div className="zoom-control">
            <button type="button" onClick={() => setCamera((value) => ({ ...value, zoom: Math.max(0.25, value.zoom / 1.25) }))} aria-label="Zoom out">−</button>
            <button type="button" className="zoom-value" onClick={() => setCamera({ zoom: 1, pan: { x: 0, y: 0 } })}>{zoomPercent}%</button>
            <button type="button" onClick={() => setCamera((value) => ({ ...value, zoom: Math.min(16, value.zoom * 1.25) }))} aria-label="Zoom in">+</button>
          </div>
          <span className="render-stat">{analysisBusy ? analysisStatus : busy ? "Generating…" : elapsed !== undefined ? `${totalTiles.toLocaleString()} tiles · ${(elapsed / 1000).toFixed(2)}s` : "Waiting for geometry"}</span>
        </div>
      </main>

      <aside className="export-bar">
        <div><p>Export</p><span>Vector geometry or a shareable raster</span></div>
        {artworks.length > 1 && (
          <label><span>Output</span><select value={exportTarget} onChange={(event) => setExportTarget(event.target.value)}><option value="composition">Comparison grid</option>{artworks.map((artwork) => <option value={artwork.id} key={artwork.id}>{artwork.label}</option>)}</select></label>
        )}
        <label><span>PNG width</span><input type="number" min="128" max="8192" value={exportWidth} onChange={(event) => setExportWidth(Math.min(8192, Math.max(128, Number(event.target.value))))}/></label>
        <button type="button" disabled={!chosenArtworks.length || busy || analysisBusy} onClick={() => void downloadSvg(chosenArtworks, masks, settings).catch((caught) => setError(caught instanceof Error ? caught.message : "Export failed."))}>SVG <span>↗</span></button>
        <button type="button" className="export-primary" disabled={!chosenArtworks.length || busy || analysisBusy} onClick={() => void downloadPng(chosenArtworks, masks, settings, exportWidth).catch((caught) => setError(caught instanceof Error ? caught.message : "Export failed."))}>PNG <span>↓</span></button>
      </aside>

      {downloadPrompt && (
        <div className="model-download-backdrop" role="presentation">
          <section className="model-download" role="dialog" aria-modal="true" aria-label={`Download ${downloadPrompt} model`}>
            <span className="download-kicker">Runs locally</span>
            <h2>{downloadPrompt === "depth" ? "Download the depth model?" : "Download the subject model?"}</h2>
            <p>{downloadPrompt === "depth" ? "Depth-aware sizing needs a one-time download of about 27 MB." : "Automatic subject emphasis needs a one-time download of about 44 MB."} The image stays in this browser, and the model is reused from the browser cache when available.</p>
            <div>
              <button type="button" onClick={() => setDownloadPrompt(undefined)}>Cancel</button>
              <button type="button" className="download-confirm" onClick={() => {
                localStorage.setItem(MODEL_CONSENT_KEYS[downloadPrompt], "1");
                if (downloadPrompt === "depth") setSettings((value) => ({ ...value, depth: { ...value.depth, enabled: true } }));
                else setSettings((value) => ({ ...value, depth: { ...value.depth, subjectEnabled: true } }));
                setDownloadPrompt(undefined);
              }}>Download &amp; continue</button>
            </div>
          </section>
        </div>
      )}

      {editorOpen && analysis && (
        <DepthEditor
          analysis={analysis}
          originalUrl={upload.previewUrl}
          strokes={strokes}
          subjectReady={subjectEstimated}
          onChange={setStrokes}
          onClose={() => setEditorOpen(false)}
        />
      )}

      {error && <div className="toast" role="alert"><span>{error}</span><button type="button" onClick={() => setError(undefined)}>×</button></div>}
    </div>
  );
}

export default App;
