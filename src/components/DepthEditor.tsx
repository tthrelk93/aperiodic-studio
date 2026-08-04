import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DepthAnalysis,
  DepthBrushStroke,
  DepthBrushTool,
  DepthEditorLayer,
  Point,
  ScalarField
} from "../core/types";

interface DepthEditorProps {
  analysis: DepthAnalysis;
  originalUrl: string;
  strokes: DepthBrushStroke[];
  subjectReady: boolean;
  onChange: (strokes: DepthBrushStroke[]) => void;
  onClose: () => void;
}

function fieldCanvas(field: ScalarField): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = field.width;
  canvas.height = field.height;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  const pixels = new Uint8ClampedArray(field.data.length * 4);
  for (let index = 0; index < field.data.length; index += 1) {
    const value = field.data[index];
    pixels[index * 4] = value;
    pixels[index * 4 + 1] = value;
    pixels[index * 4 + 2] = value;
    pixels[index * 4 + 3] = 255;
  }
  context.putImageData(new ImageData(pixels, field.width, field.height), 0, 0);
  return canvas;
}

function normalizedPoint(event: React.PointerEvent<HTMLCanvasElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))
  };
}

export default function DepthEditor({
  analysis,
  originalUrl,
  strokes,
  subjectReady,
  onChange,
  onClose
}: DepthEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | undefined>(undefined);
  const [layer, setLayer] = useState<DepthEditorLayer>("depth");
  const [tool, setTool] = useState<DepthBrushTool>("near");
  const [size, setSize] = useState(0.08);
  const [softness, setSoftness] = useState(0.5);
  const [strength, setStrength] = useState(0.75);
  const [draft, setDraft] = useState<Point[]>([]);
  const [redo, setRedo] = useState<DepthBrushStroke[]>([]);
  const drawing = useRef(false);

  const activeField = layer === "depth" ? analysis.effectiveDepth : analysis.subject;
  const overlay = useMemo(() => activeField ? fieldCanvas(activeField) : undefined, [activeField]);

  useEffect(() => {
    const image = new Image();
    image.src = originalUrl;
    image.onload = () => {
      imageRef.current = image;
      setDraft((value) => value.slice());
    };
  }, [originalUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = analysis.effectiveDepth.width;
    canvas.height = analysis.effectiveDepth.height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    if (imageRef.current) context.drawImage(imageRef.current, 0, 0, canvas.width, canvas.height);
    else {
      context.fillStyle = "#20211d";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (overlay) {
      context.save();
      context.globalAlpha = layer === "depth" ? 0.68 : 0.76;
      context.globalCompositeOperation = layer === "depth" ? "luminosity" : "screen";
      context.drawImage(overlay, 0, 0, canvas.width, canvas.height);
      context.restore();
    }
    if (draft.length > 0) {
      context.save();
      context.strokeStyle = tool === "far" || tool === "remove" ? "#789dff" : tool === "erase" ? "#f7f5ee" : "#ff6846";
      context.lineWidth = size * Math.min(canvas.width, canvas.height);
      context.lineCap = "round";
      context.lineJoin = "round";
      context.globalAlpha = 0.7;
      context.beginPath();
      draft.forEach((point, index) => {
        if (index === 0) context.moveTo(point.x * canvas.width, point.y * canvas.height);
        else context.lineTo(point.x * canvas.width, point.y * canvas.height);
      });
      context.stroke();
      context.restore();
    }
  }, [analysis.effectiveDepth, draft, layer, overlay, size, tool]);

  const chooseLayer = (next: DepthEditorLayer) => {
    if (next === "subject" && !subjectReady) return;
    setLayer(next);
    setTool(next === "depth" ? "near" : "add");
  };

  const commitDraft = () => {
    drawing.current = false;
    if (draft.length === 0) return;
    const stroke: DepthBrushStroke = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      layer,
      tool,
      points: draft,
      size,
      softness,
      strength
    };
    onChange([...strokes, stroke]);
    setRedo([]);
    setDraft([]);
  };

  const tools: Array<{ value: DepthBrushTool; label: string }> = layer === "depth"
    ? [{ value: "near", label: "Paint near" }, { value: "far", label: "Paint far" }, { value: "erase", label: "Erase" }]
    : [{ value: "add", label: "Add subject" }, { value: "remove", label: "Remove subject" }, { value: "erase", label: "Erase" }];

  return (
    <div className="depth-editor-backdrop" role="presentation">
      <section className="depth-editor" role="dialog" aria-modal="true" aria-label="Depth and subject map editor">
        <header>
          <div><p>Depth map editor</p><span>Paint corrections directly onto the inferred maps</span></div>
          <button type="button" onClick={onClose} aria-label="Close depth editor">×</button>
        </header>
        <div className="depth-editor-body">
          <aside>
            <div className="segmented" role="group" aria-label="Map layer">
              <button type="button" className={layer === "depth" ? "active" : ""} onClick={() => chooseLayer("depth")}>Depth</button>
              <button type="button" className={layer === "subject" ? "active" : ""} disabled={!subjectReady} onClick={() => chooseLayer("subject")}>Subject</button>
            </div>
            <div className="editor-tools">
              {tools.map((candidate) => <button type="button" key={candidate.value} className={tool === candidate.value ? "active" : ""} onClick={() => setTool(candidate.value)}>{candidate.label}</button>)}
            </div>
            <label><span>Brush size</span><strong>{Math.round(size * 100)}%</strong><input type="range" min="0.01" max="0.25" step="0.01" value={size} onChange={(event) => setSize(Number(event.target.value))}/></label>
            <label><span>Softness</span><strong>{Math.round(softness * 100)}%</strong><input type="range" min="0" max="1" step="0.01" value={softness} onChange={(event) => setSoftness(Number(event.target.value))}/></label>
            <label><span>Strength</span><strong>{Math.round(strength * 100)}%</strong><input type="range" min="0.05" max="1" step="0.05" value={strength} onChange={(event) => setStrength(Number(event.target.value))}/></label>
            <div className="editor-history">
              <button type="button" disabled={strokes.length === 0} onClick={() => {
                const removed = strokes[strokes.length - 1];
                setRedo((value) => [...value, removed]);
                onChange(strokes.slice(0, -1));
              }}>Undo</button>
              <button type="button" disabled={redo.length === 0} onClick={() => {
                const restored = redo[redo.length - 1];
                onChange([...strokes, restored]);
                setRedo((value) => value.slice(0, -1));
              }}>Redo</button>
            </div>
            <button className="editor-reset" type="button" onClick={() => {
              onChange(strokes.filter((stroke) => stroke.layer !== layer));
              setRedo([]);
            }}>Reset {layer}</button>
            <button className="editor-reset" type="button" onClick={() => { onChange([]); setRedo([]); }}>Reset all edits</button>
          </aside>
          <div className="depth-editor-canvas">
            <canvas
              ref={canvasRef}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                drawing.current = true;
                setDraft([normalizedPoint(event)]);
              }}
              onPointerMove={(event) => {
                if (!drawing.current) return;
                const point = normalizedPoint(event);
                setDraft((value) => [...value, point]);
              }}
              onPointerUp={commitDraft}
              onPointerCancel={() => { drawing.current = false; setDraft([]); }}
              aria-label={`Edit ${layer} map`}
            />
            <div className="editor-legend"><span>Far / background</span><i /><span>Near / foreground</span></div>
          </div>
        </div>
      </section>
    </div>
  );
}
