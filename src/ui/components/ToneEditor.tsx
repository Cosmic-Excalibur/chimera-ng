import { useMemo, useRef, useState } from "react";
import { toneLevels, useSettings, type CustomTone, type TonePoint } from "../settings.ts";
import { Segmented } from "./Controls.tsx";

const W = 600, H = 320;
const M = { left: 42, right: 16, top: 18, bottom: 30 };
const PW = W - M.left - M.right, PH = H - M.top - M.bottom;
const TONE_STEP = 2.5;
const freq = (level: number) => 2 ** (((level - 3) * TONE_STEP) / 12);

const sortPoints = (points: TonePoint[]) => [...points].sort((a, b) => a.t - b.t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The drawn curve and a small dot per sample point; drag to edit, right-click to add/edit. */
function ToneGraph(props: { tone: CustomTone; onChange: (p: Partial<CustomTone>) => void }) {
  const { tone } = props;
  const [view, setView] = useState({ min: 1, max: 5 });
  const [selected, setSelected] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ i: number } | null>(null);
  const zoomDrag = useRef<{ y: number; min: number; max: number; moved: boolean } | null>(null);
  const points = useMemo(() => sortPoints(tone.points), [tone.points]);
  const fLo = freq(view.min), fHi = freq(view.max);
  const y = (level: number) => M.top + PH * (1 - (freq(level) - fLo) / Math.max(1e-9, fHi - fLo));
  const x = (t: number) => M.left + t * PW;
  const levelAt = (py: number) => 3 + (12 / TONE_STEP) * Math.log2(fLo + (1 - (py - M.top) / PH) * (fHi - fLo));
  const timeAt = (px: number) => clamp((px - M.left) / PW, 0, 1);
  const setPoints = (next: TonePoint[], sel = selected) => {
    const sorted = sortPoints(next);
    props.onChange({ points: sorted });
    if (sel != null) setSelected(sortPoints(next).findIndex((p) => p === sorted[Math.min(sel, sorted.length - 1)]));
  };
  const svgPoint = (e: React.PointerEvent | React.MouseEvent) => {
    const el = svg.current;
    const p = el?.createSVGPoint();
    if (!el || !p) return { x: 0, y: 0 };
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(el.getScreenCTM()!.inverse());
    return { x: q.x, y: q.y };
  };
  const hit = (px: number, py: number) => {
    let best = -1, d = 13;
    points.forEach((p, i) => {
      const dd = Math.hypot(x(p.t) - px, y(p.level) - py);
      if (dd < d) { d = dd; best = i; }
    });
    return best;
  };
  const snapT = (t: number, divisions: number, off: boolean) => (off ? clamp(t, 0, 1) : clamp(Math.round(t * divisions) / divisions, 0, 1));
  const snapLevel = (l: number, off: boolean) => (off ? l : Math.round(l));

  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const p = svgPoint(e);
    const i = hit(p.x, p.y);
    if (i < 0) { setSelected(null); setEdit(null); return; }
    setSelected(i);
    drag.current = { i };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = svgPoint(e);
    const next = points.map((q) => ({ ...q }));
    const at = next[d.i];
    const lo = d.i > 0 ? next[d.i - 1].t + 0.01 : 0;
    const hi = d.i < next.length - 1 ? next[d.i + 1].t - 0.01 : 1;
    const off = e.shiftKey;
    at.t = clamp(snapT(timeAt(p.x), Math.max(1, points.length), off), lo, hi);
    at.level = snapLevel(levelAt(p.y), off);
    props.onChange({ points: sortPoints(next) });
  };
  const onUp = () => { drag.current = null; };
  const onContext = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const p = svgPoint(e);
    const i = hit(p.x, p.y);
    if (i >= 0) { setSelected(i); setEdit(i); return; }
    const off = e.shiftKey;
    const addedPoint = { t: snapT(timeAt(p.x), Math.max(1, points.length), off), level: snapLevel(levelAt(p.y), off) };
    const next = [...points, addedPoint].sort((a, b) => a.t - b.t);
    props.onChange({ points: next });
    setSelected(next.indexOf(addedPoint));
    setEdit(null);
  };
  const zoom = (factor: number) => {
    const center = (view.min + view.max) / 2, span = clamp((view.max - view.min) * factor, 0.75, 10);
    setView({ min: center - span / 2, max: center + span / 2 });
  };
  const zoomDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    zoomDrag.current = { y: e.clientY, min: view.min, max: view.max, moved: false };
  };
  const zoomMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = zoomDrag.current;
    if (!d) return;
    const dy = e.clientY - d.y;
    if (Math.abs(dy) < 3) return;
    d.moved = true;
    const factor = Math.exp(dy / 260);
    const center = (d.min + d.max) / 2, span = clamp((d.max - d.min) * factor, 0.75, 10);
    setView({ min: center - span / 2, max: center + span / 2 });
  };
  const zoomUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = zoomDrag.current;
    zoomDrag.current = null;
    if (d && !d.moved) {
      // a plain click is a modest zoom step
      e.preventDefault();
      zoom(e.currentTarget.textContent === "+" ? 0.82 : 1.22);
    }
  };

  const ticks: number[] = [];
  for (let l = Math.ceil(view.min); l <= Math.floor(view.max); l++) ticks.push(l);
  const divisions = Math.max(1, points.length);
  const curve = toneLevels({ ...tone, mode: "curve" });
  const path = curve.map((level, i) => `${i === 0 ? "M" : "L"}${x(i / (curve.length - 1)).toFixed(1)} ${y(level).toFixed(1)}`).join(" ");
  const ePoint = edit != null ? points[edit] : null;

  return (
    <div className="tone-graph">
      <div className="tone-graph-tools">
        <Segmented<"linear" | "bezier"> label="Curve" value={tone.curve} onChange={(curve) => props.onChange({ curve })} options={[{ value: "linear", label: "Straight" }, { value: "bezier", label: "Bezier" }]} />
        <div className="tone-zoom" aria-label="Vertical zoom">
          <button type="button" onPointerDown={zoomDown} onPointerMove={zoomMove} onPointerUp={zoomUp} onPointerCancel={zoomUp} title="Drag up/down to zoom the level axis">+</button>
          <button type="button" onPointerDown={zoomDown} onPointerMove={zoomMove} onPointerUp={zoomUp} onPointerCancel={zoomUp} title="Drag down/up to zoom the level axis">−</button>
        </div>
      </div>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Tone curve editor. Right-click to add a sample point; drag points with the left mouse button." onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onContextMenu={onContext}>
        <rect x={M.left} y={M.top} width={PW} height={PH} className="tone-graph-bg" />
        {ticks.map((l) => (
          <g key={l}>
            <line x1={M.left} x2={W - M.right} y1={y(l)} y2={y(l)} className="tone-grid" />
            <text x={M.left - 8} y={y(l) + 3} textAnchor="end" className="tone-axis-text">{l}</text>
          </g>
        ))}
        {Array.from({ length: divisions + 1 }, (_, k) => (
          <line key={k} x1={x(k / divisions)} x2={x(k / divisions)} y1={M.top} y2={H - M.bottom} className="tone-grid" />
        ))}
        <text x={M.left} y={H - 8} className="tone-axis-text">0</text>
        <text x={W - M.right} y={H - 8} textAnchor="end" className="tone-axis-text">1</text>
        <text x={M.left - 8} y={M.top + 8} textAnchor="end" className="tone-axis-text">level</text>
        {path && <path d={path} className="tone-curve" />}
        {points.map((p, i) => (
          <circle key={i} cx={x(p.t)} cy={y(p.level)} r={selected === i ? 7 : 5} className={`tone-point${selected === i ? " on" : ""}`} />
        ))}
      </svg>
      {ePoint && (
        <div className="tone-point-edit" style={{ left: `${(x(ePoint.t) / W) * 100}%`, top: `${(y(ePoint.level) / H) * 100}%` }} onPointerDown={(e) => e.stopPropagation()}>
          <label>
            t
            <input type="number" step="0.01" min={0} max={1} value={ePoint.t.toFixed(2)} onChange={(e) => {
              const next = points.map((q) => ({ ...q })); const at = next[edit!]; const lo = edit! > 0 ? next[edit! - 1].t + 0.01 : 0, hi = edit! < next.length - 1 ? next[edit! + 1].t - 0.01 : 1;
              at.t = clamp(Number(e.target.value), lo, hi); props.onChange({ points: next });
            }} />
          </label>
          <label>
            level
            <input type="number" step="0.1" value={ePoint.level.toFixed(1)} onChange={(e) => {
              const next = points.map((q) => ({ ...q })); next[edit!].level = Number(e.target.value); props.onChange({ points: next });
            }} />
          </label>
          <button type="button" onClick={() => setEdit(null)} title="Close">×</button>
        </div>
      )}
    </div>
  );
}

function ToneCard(props: { tone: CustomTone; duplicate: boolean }) {
  const { editTone, removeTone } = useSettings();
  const { tone } = props;
  const nameInvalid = !tone.name.trim() || /[\[\]]/.test(tone.name) || props.duplicate;
  return (
    <section className="tone-card" aria-label={`Custom tone ${tone.name || "unnamed"}`}>
      <div className="tone-card-head">
        <label>
          Name
          <input type="text" value={tone.name} onChange={(e) => editTone(tone.id, { name: e.target.value })} placeholder="例如 高平 / high" aria-invalid={nameInvalid} />
        </label>
        <Segmented<"levels" | "curve">
          label="Tone mode"
          value={tone.mode}
          onChange={(mode) => editTone(tone.id, { mode })}
          options={[{ value: "levels", label: "Five-level" }, { value: "curve", label: "Curve" }]}
        />
        <button type="button" className="tone-delete" onClick={() => removeTone(tone.id)} title="Delete this tone">×</button>
      </div>
      {nameInvalid && <p className="tone-error">Use a non-empty, unique name without [ or ].</p>}
      {tone.mode === "levels" ? (
        <label className="tone-levels">
          Five-level notation
          <input type="text" value={tone.levels} onChange={(e) => editTone(tone.id, { levels: e.target.value })} placeholder="例如 55 或 214" />
          <span className="tone-hint">Digits 1–5, one per time step: 55 = level 5 to 5, 214 = low → high → mid-low.</span>
        </label>
      ) : (
        <ToneGraph tone={tone} onChange={(patch) => editTone(tone.id, patch)} />
      )}
      <p className="tone-hint">In the text box, write the name after a syllable in brackets: <code>ni[{tone.name || "name"}]</code>.</p>
    </section>
  );
}

/** Settings section: named tones, each defined by five levels or a drawn curve. */
export function ToneEditor() {
  const { customTones, addTone } = useSettings();
  const names = customTones.map((t) => t.name.trim());
  return (
    <div className="tone-editor">
      <div className="tone-editor-head">
        <p>Define a tone once, then write it as [name] after a syllable.</p>
        <button type="button" className="chip" onClick={addTone}>Add tone</button>
      </div>
      {!customTones.length && <p className="settings-empty">No custom tones yet.</p>}
      {customTones.map((tone) => (
        <ToneCard key={tone.id} tone={tone} duplicate={!!tone.name.trim() && names.filter((n) => n === tone.name.trim()).length > 1} />
      ))}
    </div>
  );
}
