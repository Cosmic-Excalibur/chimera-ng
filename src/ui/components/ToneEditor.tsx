import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { defaultTonePoints, normalizedControls, straightControls, toneLevels, useSettings, type CustomTone, type TonePoint } from "../settings.ts";
import { useStore } from "../store.ts";
import { speakTone, useSpeech } from "../speech.ts";
import { Segmented } from "./Controls.tsx";

const W = 600, H = 320;
const M = { left: 42, right: 16, top: 18, bottom: 30 };
const PW = W - M.left - M.right, PH = H - M.top - M.bottom;
const TONE_STEP = 2.5;
const freq = (level: number) => 2 ** (((level - 3) * TONE_STEP) / 12);

const sortPoints = (points: TonePoint[]) => [...points].sort((a, b) => a.t - b.t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const bezier = (a: number, b: number, c: number, d: number, u: number) => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};
const SNAP_PX = 7;

/** One curve segment drawn through its four cubic Bezier points. */
function segmentPath(p0: TonePoint, c1: TonePoint, c2: TonePoint, p1: TonePoint, x: (t: number) => number, y: (l: number) => number) {
  let d = "";
  for (let k = 0; k <= 28; k++) {
    const u = k / 28;
    d += `${k === 0 ? "M" : "L"}${x(bezier(p0.t, c1.t, c2.t, p1.t, u)).toFixed(1)} ${y(bezier(p0.level, c1.level, c2.level, p1.level, u)).toFixed(1)}`;
  }
  return d;
}

/** The drawn curve, sample points, and one pair of Bezier handles per segment. */
function ToneGraph(props: { tone: CustomTone; onChange: (p: Partial<CustomTone>) => void }) {
  const { tone } = props;
  const [view, setView] = useState({ min: 1, max: 5 });
  const [selected, setSelected] = useState<number | null>(null);
  const [selectedSegment, setSelectedSegment] = useState<number | null>(null);
  const [edit, setEdit] = useState<number | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const editRef = useRef<HTMLDivElement>(null);
  const [editPos, setEditPos] = useState<{ left: number; top: number } | null>(null);
  const drag = useRef<{ kind: "point"; i: number } | { kind: "control"; segment: number; which: "c1" | "c2" } | { kind: "pan"; y: number; min: number; max: number } | null>(null);
  const zoomDrag = useRef<{ y: number; min: number; max: number; moved: boolean } | null>(null);
  const points = useMemo(() => sortPoints(tone.points), [tone.points]);
  const controls = useMemo(() => normalizedControls(points, tone.controls), [points, tone.controls]);
  const fLo = freq(view.min), fHi = freq(view.max);
  const y = (level: number) => M.top + PH * (1 - (freq(level) - fLo) / Math.max(1e-9, fHi - fLo));
  const x = (t: number) => M.left + t * PW;
  const levelAt = (py: number) => 3 + (12 / TONE_STEP) * Math.log2(fLo + (1 - (py - M.top) / PH) * (fHi - fLo));
  const timeAt = (px: number) => clamp((px - M.left) / PW, 0, 1);
  const svgPoint = (e: React.PointerEvent | React.MouseEvent) => {
    const el = svg.current;
    const p = el?.createSVGPoint();
    if (!el || !p) return { x: 0, y: 0 };
    p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(el.getScreenCTM()!.inverse());
    return { x: q.x, y: q.y };
  };
  const hitPoint = (px: number, py: number) => {
    let best = -1, d = 13;
    points.forEach((p, i) => {
      const dd = Math.hypot(x(p.t) - px, y(p.level) - py);
      if (dd < d) { d = dd; best = i; }
    });
    return best;
  };
  const hitControl = (px: number, py: number): { segment: number; which: "c1" | "c2" } | null => {
    let best: { segment: number; which: "c1" | "c2" } | null = null, d = 12;
    controls.forEach((c, segment) => {
      (["c1", "c2"] as const).forEach((which) => {
        const p = c[which];
        const dd = Math.hypot(x(p.t) - px, y(p.level) - py);
        if (dd < d) { d = dd; best = { segment, which }; }
      });
    });
    return best;
  };
  const hitSegment = (px: number, py: number) => {
    let best = -1, d = 10;
    controls.forEach((c, i) => {
      const a = points[i], b = points[i + 1];
      if (!a || !b) return;
      for (let k = 0; k <= 32; k++) {
        const u = k / 32;
        const dd = Math.hypot(x(bezier(a.t, c.c1.t, c.c2.t, b.t, u)) - px, y(bezier(a.level, c.c1.level, c.c2.level, b.level, u)) - py);
        if (dd < d) { d = dd; best = i; }
      }
    });
    return best;
  };
  /** Snap only when a drag comes close to a grid line: just past the line stays free. */
  const snap = (t: number, level: number, off: boolean) => {
    if (off) return { t, level };
    const divisions = Math.max(1, points.length - 1);
    const gT = Math.round(t * divisions) / divisions;
    const gL = Math.round(level);
    return {
      t: Math.abs(x(t) - x(gT)) <= SNAP_PX ? gT : t,
      level: Math.abs(y(level) - y(gL)) <= SNAP_PX ? gL : level,
    };
  };
  /** A gap whose handles lie on the samples' straight line; moving a sample must keep it straight. */
  const isStraight = (seg: number) => {
    const a = points[seg], b = points[seg + 1], c = controls[seg];
    if (!a || !b || !c) return false;
    const dt = b.t - a.t, dl = b.level - a.level;
    const off = (p: TonePoint) => Math.abs((p.t - a.t) * dl - (p.level - a.level) * dt);
    const scale = Math.max(1e-6, Math.abs(dt) + Math.abs(dl));
    return off(c.c1) <= 1e-7 * scale && off(c.c2) <= 1e-7 * scale;
  };
  /** Move a sample and carry its adjacent handles with it, keeping each handle inside its gap. */
  const movePoint = (i: number, t: number, level: number) => {
    const next = points.map((q) => ({ ...q }));
    const dt = t - next[i].t, dl = level - next[i].level;
    next[i] = { t, level };
    const nextC = controls.map((c) => ({ c1: { ...c.c1 }, c2: { ...c.c2 } }));
    for (const seg of [i - 1, i]) {
      const c = nextC[seg];
      if (!c) continue;
      const a = next[seg], b = next[seg + 1];
      if (isStraight(seg)) {
        nextC[seg] = straightControls(a, b);
        continue;
      }
      // The handle attached to the dragged sample follows it; the handle attached to the other
      // endpoint stays with that endpoint. (The old code translated both ends' handles by dt, so
      // a straight gap bent and a curved gap slid away from its far anchor.)
      const which = seg === i - 1 ? "c2" : "c1";
      c[which] = { t: clamp(c[which].t + dt, a.t, b.t), level: c[which].level + dl };
      // keep the other time handle inside the new gap
      const other = which === "c1" ? "c2" : "c1";
      c[other].t = clamp(c[other].t, a.t, b.t);
    }
    props.onChange({ points: next, controls: nextC });
  };
  const onDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    // dragging a handle must not start a text selection or a native image/SVG drag
    e.preventDefault();
    const p = svgPoint(e);
    const i = hitPoint(p.x, p.y);
    if (i >= 0) {
      setSelected(i); setSelectedSegment(null); setEdit(null);
      drag.current = { kind: "point", i };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    const c = hitControl(p.x, p.y);
    if (c) {
      setSelected(null); setSelectedSegment(c.segment); setEdit(null);
      drag.current = { kind: "control", ...c };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    setSelected(null); setSelectedSegment(null); setEdit(null);
    // empty graph: drag the coordinate system's level view (left-click; right-click still adds a
    // sample). Capture on the svg so the pan continues outside the graph.
    drag.current = { kind: "pan", y: e.clientY, min: view.min, max: view.max };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d) return;
    const p = svgPoint(e);
    if (d.kind === "point") {
      const rawT = timeAt(p.x), rawL = levelAt(p.y);
      const lo = d.i > 0 ? points[d.i - 1].t + 0.01 : 0;
      const hi = d.i < points.length - 1 ? points[d.i + 1].t - 0.01 : 1;
      const s = snap(rawT, rawL, e.shiftKey);
      // The first and last samples stay at their time; only their level can move.
      const endpoint = d.i === 0 || d.i === points.length - 1;
      movePoint(d.i, endpoint ? points[d.i].t : clamp(s.t, lo, hi), s.level);
      return;
    }
    if (d.kind === "pan") {
      // Shift the frequency window by the same proportion as the pointer moves down the plot, so
      // panning follows the cursor even though the level axis is logarithmic.
      const fLo = freq(d.min), fHi = freq(d.max), spanF = fHi - fLo;
      const shift = (e.clientY - d.y) * (spanF / PH);
      const toLevel = (f: number) => 3 + (12 / TONE_STEP) * Math.log2(f);
      setView({ min: toLevel(fLo + shift), max: toLevel(fHi + shift) });
      return;
    }
    const c = controls[d.segment];
    if (!c) return;
    const a = points[d.segment], b = points[d.segment + 1];
    const nextC = controls.map((q) => ({ c1: { ...q.c1 }, c2: { ...q.c2 } }));
    nextC[d.segment][d.which] = { t: clamp(timeAt(p.x), a.t, b.t), level: levelAt(p.y) };
    props.onChange({ controls: nextC });
  };
  const onUp = () => { drag.current = null; };
  const onContext = (e: React.MouseEvent<SVGSVGElement>) => {
    e.preventDefault();
    const p = svgPoint(e);
    const i = hitPoint(p.x, p.y);
    if (i >= 0) { setSelected(i); setSelectedSegment(null); setEdit(i); return; }
    const c = hitControl(p.x, p.y);
    if (c) { setSelected(null); setSelectedSegment(c.segment); setEdit(null); return; }
    const seg = hitSegment(p.x, p.y);
    if (seg >= 0) { setSelected(null); setSelectedSegment(seg); setEdit(null); return; }
    // Adding never moves another sample (and no snapping here): the new point keeps the click's time.
    const added = { t: timeAt(p.x), level: levelAt(p.y) };
    const next = sortPoints([...points, added]);
    if (next.length === 1) {
      props.onChange({ points: next, controls: [] });
      setSelected(0); setSelectedSegment(null); setEdit(null);
      return;
    }
    const k = next.indexOf(added);
    let nextC;
    if (k === 0) nextC = [straightControls(next[0], next[1]), ...controls];
    else if (k === next.length - 1) nextC = [...controls, straightControls(next[k - 1], next[k])];
    else nextC = [...controls.slice(0, k - 1), straightControls(next[k - 1], next[k]), straightControls(next[k], next[k + 1]), ...controls.slice(k)];
    props.onChange({ points: next, controls: nextC });
    setSelected(k); setSelectedSegment(null); setEdit(null);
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
      e.preventDefault();
      zoom(e.currentTarget.textContent === "+" ? 0.82 : 1.22);
    }
  };

  const ticks: number[] = [];
  for (let l = Math.ceil(view.min); l <= Math.floor(view.max); l++) ticks.push(l);
  const divisions = Math.max(1, points.length - 1);
  const ePoint = edit != null ? points[edit] : null;
  const segmentMid = selectedSegment != null && points[selectedSegment] && points[selectedSegment + 1] && controls[selectedSegment]
    ? (() => {
        const a = points[selectedSegment], b = points[selectedSegment + 1], c = controls[selectedSegment];
        return { t: bezier(a.t, c.c1.t, c.c2.t, b.t, 0.5), level: bezier(a.level, c.c1.level, c.c2.level, b.level, 0.5) };
      })()
    : null;
  const resetSegment = () => {
    if (selectedSegment == null) return;
    const nextC = controls.map((c) => ({ c1: { ...c.c1 }, c2: { ...c.c2 } }));
    const a = points[selectedSegment], b = points[selectedSegment + 1];
    if (!a || !b) return;
    nextC[selectedSegment] = straightControls(a, b);
    props.onChange({ controls: nextC });
    // the reset button is the segment's context action; it goes away with the selection
    setSelectedSegment(null);
    setSelected(null);
    setEdit(null);
  };
  const resetGraph = () => {
    const next = defaultTonePoints();
    props.onChange({ points: next, controls: normalizedControls(next) });
    setSelected(null);
    setSelectedSegment(null);
    setEdit(null);
    setView({ min: 1, max: 5 });
  };
  const deletePoint = (i: number) => {
    // The two boundary samples anchor the curve and stay; only interior samples can go.
    if (points.length <= 2 || i === 0 || i === points.length - 1) return;
    const next = points.filter((_, j) => j !== i);
    const nextC = i === 0
      ? controls.slice(1)
      : i === points.length - 1
        ? controls.slice(0, -1)
        : [...controls.slice(0, i - 1), straightControls(next[i - 1], next[i]), ...controls.slice(i + 1)];
    props.onChange({ points: next, controls: nextC });
    setEdit(null);
    setSelected(null);
    setSelectedSegment(null);
  };

  // The point editor is fixed to the viewport and flips/clamps so a point near either browser
  // edge keeps its whole menu visible. Scroll/resize closes it rather than leaving it detached.
  useLayoutEffect(() => {
    const el = editRef.current, field = svg.current;
    if (edit == null || !el || !field) { setEditPos(null); return; }
    const p = points[edit];
    if (!p) { setEditPos(null); return; }
    const place = () => {
      const r = field.getBoundingClientRect();
      const px = r.left + (x(p.t) / W) * r.width;
      const py = r.top + (y(p.level) / H) * r.height;
      const m = el.getBoundingClientRect();
      const margin = 8;
      let left = px + 12;
      if (left + m.width > window.innerWidth - margin) left = px - 12 - m.width;
      left = Math.max(margin, Math.min(left, window.innerWidth - margin - m.width));
      let top = py - m.height / 2;
      top = Math.max(margin, Math.min(top, window.innerHeight - margin - m.height));
      setEditPos({ left, top });
    };
    place();
    const close = () => setEdit(null);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [edit, points, view]);

  return (
    <div className="tone-graph" onDragStart={(e) => e.preventDefault()}>
      <div className="tone-graph-tools">
        <span className="tone-hint">Drag the background to pan levels; drag the small handles to shape a gap; right-click a curve to reset it.</span>
        <div className="tone-graph-actions">
          <button type="button" className="tone-reset-graph" onClick={resetGraph} title="Reset the curve to three flat level-3 samples" aria-label="Reset the curve">
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M20 11a8 8 0 1 0-2.34 5.66" />
              <path d="M20 4v7h-7" />
            </svg>
          </button>
          <div className="tone-zoom" aria-label="Vertical zoom">
            <button type="button" onPointerDown={zoomDown} onPointerMove={zoomMove} onPointerUp={zoomUp} onPointerCancel={zoomUp} title="Drag up/down to zoom the level axis">+</button>
            <button type="button" onPointerDown={zoomDown} onPointerMove={zoomMove} onPointerUp={zoomUp} onPointerCancel={zoomUp} title="Drag down/up to zoom the level axis">−</button>
          </div>
        </div>
      </div>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        data-view={`${view.min.toFixed(2)},${view.max.toFixed(2)}`}
        role="img"
        aria-label="Tone curve editor. Drag sample points and their Bezier control handles; right-click a curve to select it or empty space to add a sample point."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onContextMenu={onContext}
      >
        <rect x={M.left} y={M.top} width={PW} height={PH} className="tone-graph-bg" />
        {ticks.map((l) => (
          <g key={l}>
            <line x1={M.left} x2={W - M.right} y1={y(l)} y2={y(l)} className="tone-grid" />
            <text x={M.left - 8} y={y(l) + 3} textAnchor="end" className="tone-axis-text">{l}</text>
          </g>
        ))}
        {Array.from({ length: divisions + 1 }, (_, k) => (
          <line key={`t-${k}`} x1={x(k / divisions)} x2={x(k / divisions)} y1={M.top} y2={H - M.bottom} className="tone-grid" />
        ))}
        <text x={M.left} y={H - 8} className="tone-axis-text">0</text>
        <text x={W - M.right} y={H - 8} textAnchor="end" className="tone-axis-text">1</text>
        {points.slice(0, -1).map((a, i) => {
          const b = points[i + 1], c = controls[i];
          if (!c) return null;
          return (
            <g key={`seg-${i}`}>
              <line x1={x(a.t)} y1={y(a.level)} x2={x(c.c1.t)} y2={y(c.c1.level)} className="tone-handle" />
              <line x1={x(b.t)} y1={y(b.level)} x2={x(c.c2.t)} y2={y(c.c2.level)} className="tone-handle" />
              <path d={segmentPath(a, c.c1, c.c2, b, x, y)} className={`tone-curve${selectedSegment === i ? " on" : ""}`} />
            </g>
          );
        })}
        {controls.map((c, i) => (
          <g key={`ctl-${i}`}>
            <circle cx={x(c.c1.t)} cy={y(c.c1.level)} r={selectedSegment === i ? 4.5 : 3.5} className={`tone-control${selectedSegment === i ? " on" : ""}`} />
            <circle cx={x(c.c2.t)} cy={y(c.c2.level)} r={selectedSegment === i ? 4.5 : 3.5} className={`tone-control${selectedSegment === i ? " on" : ""}`} />
          </g>
        ))}
        {points.map((p, i) => (
          <circle key={i} cx={x(p.t)} cy={y(p.level)} r={selected === i ? 7 : 5} className={`tone-point${selected === i ? " on" : ""}`} />
        ))}
      </svg>
      {segmentMid && selectedSegment != null && (
        <button
          type="button"
          className="tone-reset"
          style={{ left: `${(x(segmentMid.t) / W) * 100}%`, top: `${(y(segmentMid.level) / H) * 100}%` }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={resetSegment}
          title="Reset this segment's control points (straight line)"
        >
          reset
        </button>
      )}
      {ePoint && (
        <div ref={editRef} className="tone-point-edit" style={editPos ? { left: editPos.left, top: editPos.top } : { visibility: "hidden" }} onPointerDown={(e) => e.stopPropagation()}>
          <label>
            t
            <input type="number" step="0.01" min={0} max={1} value={ePoint.t.toFixed(2)} disabled={edit === 0 || edit === points.length - 1} title={edit === 0 || edit === points.length - 1 ? "The end samples stay at their time" : undefined} onChange={(e) => {
              const lo = edit! > 0 ? points[edit! - 1].t + 0.01 : 0, hi = edit! < points.length - 1 ? points[edit! + 1].t - 0.01 : 1;
              movePoint(edit!, clamp(Number(e.target.value), lo, hi), ePoint.level);
            }} />
          </label>
          <label>
            level
            <input type="number" step="0.1" value={ePoint.level.toFixed(1)} onChange={(e) => movePoint(edit!, ePoint.t, Number(e.target.value))} />
          </label>
          <button type="button" className="tone-point-delete" onClick={() => deletePoint(edit!)} disabled={edit === 0 || edit === points.length - 1 || points.length <= 2} title={edit === 0 || edit === points.length - 1 ? "The end samples cannot be deleted" : points.length <= 2 ? "At least two sample points are required" : "Delete this sample point"} aria-label="Delete sample point">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" />
            </svg>
          </button>
          <button type="button" className="tone-point-close" onClick={() => setEdit(null)} title="Close" aria-label="Close point editor">×</button>
        </div>
      )}
    </div>
  );
}

function ToneCard(props: { tone: CustomTone; duplicate: boolean }) {
  const { editTone, duplicateTone, removeTone } = useSettings();
  const { tone } = props;
  const start = useStore((s) => s.start);
  const body = useStore((s) => s.body);
  const f0 = useStore((s) => s.source.f0);
  const rate = useSpeech((s) => s.rate);
  const [expanded, setExpanded] = useState(false);
  const nameInvalid = !tone.name.trim() || /[\[\]]/.test(tone.name) || props.duplicate;
  const detailsId = `tone-details-${tone.id}`;
  const audition = async () => {
    await start();
    if (!useStore.getState().started) return;
    speakTone("ɑ[__preview_tone__]", { body, rate, f0 }, toneLevels(tone));
  };
  return (
    <section className="tone-card" aria-label={`Custom tone ${tone.name || "unnamed"}`}>
      <div className="tone-card-head">
        <label>
          Name
          <input
            type="text"
            value={tone.name}
            onChange={(e) => editTone(tone.id, { name: e.target.value })}
            onBlur={() => {
              const name = tone.name.trim();
              if (name !== tone.name) editTone(tone.id, { name });
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            placeholder="例如 高平 / high"
            aria-invalid={nameInvalid}
          />
        </label>
        <div className="tone-card-actions">
          <button type="button" className="tone-icon tone-audition" onClick={() => void audition()} title="Preview [ɑ] with this tone" aria-label="Preview [ɑ] with this tone">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <path d="M4 9v6h4l5 4V5L8 9H4z" />
              <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" />
            </svg>
          </button>
          <button type="button" className="tone-icon tone-copy" onClick={() => duplicateTone(tone.id)} title="Duplicate this tone" aria-label="Duplicate this tone">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="9" width="11" height="11" rx="1.5" />
              <path d="M15 9V5.5A1.5 1.5 0 0 0 13.5 4h-8A1.5 1.5 0 0 0 4 5.5v8A1.5 1.5 0 0 0 5.5 15H9" />
            </svg>
          </button>
          <button type="button" className="tone-icon tone-toggle" onClick={() => setExpanded((v) => !v)} aria-expanded={expanded} aria-controls={detailsId} title={expanded ? "Hide tone details" : "Show tone details"} aria-label={expanded ? "Hide tone details" : "Show tone details"}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          <button type="button" className="tone-delete" onClick={() => removeTone(tone.id)} title="Delete this tone">×</button>
        </div>
      </div>
      {nameInvalid && <p className="tone-error">Use a non-empty, unique name without [ or ].</p>}
      {expanded && (
        <div className="tone-details" id={detailsId}>
          <Segmented<"levels" | "curve">
            label="Tone mode"
            value={tone.mode}
            onChange={(mode) => editTone(tone.id, { mode })}
            options={[{ value: "levels", label: "Five-level" }, { value: "curve", label: "Curve" }]}
          />
          {tone.mode === "levels" ? (
            <label className="tone-levels">
              Five-level notation
              <input type="text" value={tone.levels} onChange={(e) => editTone(tone.id, { levels: e.target.value })} placeholder="例如 55 或 214" />
              <span className="tone-hint">Digits 1–5, one per time step: 5 is highest, 1 is lowest. 55 = level 5 to 5; 214 = 2 → 1 → 4 (low → lowest → high-mid).</span>
            </label>
          ) : (
            <ToneGraph tone={tone} onChange={(patch) => editTone(tone.id, patch)} />
          )}
          <p className="tone-hint">In the text box, write the name after a syllable in brackets: <code>ni[{tone.name || "name"}]</code>; in X-SAMPA Chinese, <code>ni_[{tone.name || "name"}]</code> also works.</p>
        </div>
      )}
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
