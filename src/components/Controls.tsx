import type { RenderSettings, TilingKind } from "../core/types";
import { TILING_LABELS } from "../core/types";

interface ControlsProps {
  settings: RenderSettings;
  onChange: (settings: RenderSettings) => void;
  tileCount?: number;
  depthReady: boolean;
  subjectReady: boolean;
  analysisStatus?: string;
  onDepthToggle: (enabled: boolean) => void;
  onSubjectToggle: (enabled: boolean) => void;
  onEditDepth: () => void;
}

const SYSTEMS: TilingKind[] = ["penrose", "ammann-beenker", "spectre"];

function FieldLabel({ children, value }: { children: React.ReactNode; value?: React.ReactNode }) {
  return <div className="field-label"><span>{children}</span>{value !== undefined && <strong>{value}</strong>}</div>;
}

export default function Controls({
  settings,
  onChange,
  tileCount,
  depthReady,
  subjectReady,
  analysisStatus,
  onDepthToggle,
  onSubjectToggle,
  onEditDepth
}: ControlsProps) {
  const patch = (changes: Partial<RenderSettings>) => onChange({ ...settings, ...changes });
  const patchDepth = (changes: Partial<RenderSettings["depth"]>) => patch({ depth: { ...settings.depth, ...changes } });
  const minimumSystems = settings.mode === "single" ? 1 : 2;
  const toggleSystem = (system: TilingKind) => {
    if (settings.mode === "single") {
      patch({ systems: [system, ...settings.systems.filter((candidate) => candidate !== system)] });
      return;
    }
    const selected = settings.systems.includes(system);
    if (selected && settings.systems.length <= minimumSystems) return;
    patch({ systems: selected ? settings.systems.filter((candidate) => candidate !== system) : [...settings.systems, system] });
  };

  return (
    <aside className="controls" aria-label="Artwork controls">
      <section className="control-section mode-section">
        <FieldLabel>Composition</FieldLabel>
        <div className="segmented three" role="group" aria-label="Composition mode">
          {(["single", "compare", "mixed"] as const).map((mode) => (
            <button
              key={mode}
              className={settings.mode === mode ? "active" : ""}
              onClick={() => patch({ mode })}
              type="button"
            >
              {mode[0].toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>
        <div className="system-list">
          {SYSTEMS.map((system) => {
            const selected = settings.mode === "single" ? settings.systems[0] === system : settings.systems.includes(system);
            return (
              <button
                className={`system-option ${selected ? "selected" : ""}`}
                key={system}
                type="button"
                onClick={() => toggleSystem(system)}
                aria-pressed={selected}
              >
                <span className={`system-glyph ${system}`} aria-hidden="true" />
                <span><strong>{TILING_LABELS[system]}</strong><small>{system === "penrose" ? "5-fold · two rhombs" : system === "ammann-beenker" ? "8-fold · square + rhomb" : "Chiral · one monotile"}</small></span>
                <i aria-hidden="true">{selected ? "✓" : "+"}</i>
              </button>
            );
          })}
        </div>
      </section>

      <section className="control-section">
        <FieldLabel value={tileCount ? `${tileCount.toLocaleString()} drawn` : `≈ ${settings.targetTileCount.toLocaleString()}`}>
          Tile density
        </FieldLabel>
        <input
          aria-label="Target tile count"
          type="range"
          min="500"
          max="30000"
          step="100"
          value={settings.targetTileCount}
          onChange={(event) => patch({ targetTileCount: Number(event.target.value) })}
        />
        <div className="range-hints"><span>Coarse</span><span>Fine</span></div>

        <div className="depth-toggle toggle-row">
          <div>
            <FieldLabel>Depth-aware size</FieldLabel>
            <small>Near tiles grow; distant density stays fixed</small>
          </div>
          <button
            type="button"
            aria-label="Depth-aware size"
            className={`switch ${settings.depth.enabled ? "on" : ""}`}
            aria-pressed={settings.depth.enabled}
            onClick={() => onDepthToggle(!settings.depth.enabled)}
          ><span /></button>
        </div>

        {settings.depth.enabled && (
          <div className="depth-controls">
            <FieldLabel value={`${settings.depth.nearScale.toFixed(2)}×`}>Near tile size</FieldLabel>
            <input aria-label="Near tile size" type="range" min="1" max="4" step="0.05" value={settings.depth.nearScale} onChange={(event) => patchDepth({ nearScale: Number(event.target.value) })}/>

            <FieldLabel value={settings.depth.bandCount}>Depth bands</FieldLabel>
            <input aria-label="Depth bands" type="range" min="3" max="6" step="1" value={settings.depth.bandCount} onChange={(event) => patchDepth({ bandCount: Number(event.target.value) })}/>

            <FieldLabel value={settings.depth.smoothing}>Smoothing</FieldLabel>
            <input aria-label="Depth smoothing" type="range" min="0" max="100" step="1" value={settings.depth.smoothing} onChange={(event) => patchDepth({ smoothing: Number(event.target.value) })}/>

            <FieldLabel value={`${settings.depth.feather}px`}>Band feather</FieldLabel>
            <input aria-label="Depth band feather" type="range" min="0" max="32" step="1" value={settings.depth.feather} onChange={(event) => patchDepth({ feather: Number(event.target.value) })}/>

            <FieldLabel value={`${Math.round(settings.depth.edgeProtection * 100)}%`}>Edge protection</FieldLabel>
            <input aria-label="Edge protection" type="range" min="0" max="1" step="0.01" value={settings.depth.edgeProtection} onChange={(event) => patchDepth({ edgeProtection: Number(event.target.value) })}/>

            <div className="toggle-row depth-subtoggle">
              <FieldLabel>Invert near / far</FieldLabel>
              <button type="button" className={`switch ${settings.depth.invert ? "on" : ""}`} aria-pressed={settings.depth.invert} onClick={() => patchDepth({ invert: !settings.depth.invert })}><span /></button>
            </div>

            <div className="toggle-row depth-subtoggle">
              <div><FieldLabel>Subject emphasis</FieldLabel><small>{subjectReady ? "Subject map ready" : "Optional · 44 MB first use"}</small></div>
              <button type="button" aria-label="Subject emphasis" className={`switch ${settings.depth.subjectEnabled ? "on" : ""}`} aria-pressed={settings.depth.subjectEnabled} onClick={() => onSubjectToggle(!settings.depth.subjectEnabled)}><span /></button>
            </div>

            {settings.depth.subjectEnabled && (
              <>
                <FieldLabel value={`${Math.round(settings.depth.subjectBoost * 100)}%`}>Subject boost</FieldLabel>
                <input aria-label="Subject boost" type="range" min="0" max="1" step="0.01" value={settings.depth.subjectBoost} onChange={(event) => patchDepth({ subjectBoost: Number(event.target.value) })}/>
              </>
            )}

            <button className="edit-depth-button" type="button" disabled={!depthReady} onClick={onEditDepth}>Edit depth &amp; subject maps</button>
            <div className={`analysis-status ${depthReady ? "ready" : ""}`}><span />{analysisStatus ?? (depthReady ? "Depth map ready" : "Waiting for depth analysis")}</div>
          </div>
        )}

        <FieldLabel value={`${settings.rotation}°`}>Pattern rotation</FieldLabel>
        <input
          aria-label="Pattern rotation"
          type="range"
          min="0"
          max="359"
          value={settings.rotation}
          onChange={(event) => patch({ rotation: Number(event.target.value) })}
        />

        <div className="split-fields">
          <label><span>Offset X</span><input type="number" min="-2" max="2" step="0.1" value={settings.phase.x} onChange={(event) => patch({ phase: { ...settings.phase, x: Number(event.target.value) } })}/></label>
          <label><span>Offset Y</span><input type="number" min="-2" max="2" step="0.1" value={settings.phase.y} onChange={(event) => patch({ phase: { ...settings.phase, y: Number(event.target.value) } })}/></label>
        </div>

        <FieldLabel>Color sampling</FieldLabel>
        <div className="segmented" role="group" aria-label="Color sampling">
          {(["average", "center"] as const).map((sampling) => (
            <button type="button" key={sampling} className={settings.sampling === sampling ? "active" : ""} onClick={() => patch({ sampling })}>
              {sampling === "average" ? "Area average" : "Center point"}
            </button>
          ))}
        </div>
      </section>

      {settings.mode === "mixed" && (
        <section className="control-section accent-section">
          <FieldLabel value={settings.mix.regionCount}>Organic regions</FieldLabel>
          <input type="range" min="3" max="20" value={settings.mix.regionCount} onChange={(event) => patch({ mix: { ...settings.mix, regionCount: Number(event.target.value) } })}/>
          <FieldLabel value={`${settings.mix.feather}px`}>Seam feather</FieldLabel>
          <input type="range" min="0" max="24" value={settings.mix.feather} onChange={(event) => patch({ mix: { ...settings.mix, feather: Number(event.target.value) } })}/>
          <FieldLabel value={`${settings.mix.seamWidth}px`}>Seam line</FieldLabel>
          <div className="color-range"><input type="color" value={settings.mix.seamColor} onChange={(event) => patch({ mix: { ...settings.mix, seamColor: event.target.value } })}/><input type="range" min="0" max="8" step="0.2" value={settings.mix.seamWidth} onChange={(event) => patch({ mix: { ...settings.mix, seamWidth: Number(event.target.value) } })}/></div>
        </section>
      )}

      <section className="control-section">
        <div className="toggle-row">
          <FieldLabel>Tile borders</FieldLabel>
          <button type="button" className={`switch ${settings.border.enabled ? "on" : ""}`} aria-pressed={settings.border.enabled} onClick={() => patch({ border: { ...settings.border, enabled: !settings.border.enabled } })}><span /></button>
        </div>
        {settings.border.enabled && (
          <div className="color-range"><input aria-label="Border color" type="color" value={settings.border.color} onChange={(event) => patch({ border: { ...settings.border, color: event.target.value } })}/><input aria-label="Border width" type="range" min="0.1" max="4" step="0.1" value={settings.border.width} onChange={(event) => patch({ border: { ...settings.border, width: Number(event.target.value) } })}/></div>
        )}
        <div className="toggle-row background-row">
          <FieldLabel>Transparent background</FieldLabel>
          <button type="button" className={`switch ${settings.background.transparent ? "on" : ""}`} aria-pressed={settings.background.transparent} onClick={() => patch({ background: { ...settings.background, transparent: !settings.background.transparent } })}><span /></button>
        </div>
        {!settings.background.transparent && <input className="wide-color" aria-label="Background color" type="color" value={settings.background.color} onChange={(event) => patch({ background: { ...settings.background, color: event.target.value } })}/>} 
      </section>

      <section className="control-section seed-section">
        <FieldLabel>Pattern seed</FieldLabel>
        <div className="seed-control">
          <input type="number" value={settings.seed} onChange={(event) => patch({ seed: Number(event.target.value) || 1 })}/>
          <button type="button" onClick={() => patch({ seed: Math.floor(Math.random() * 999999) + 1 })}>Regenerate</button>
        </div>
      </section>
    </aside>
  );
}
