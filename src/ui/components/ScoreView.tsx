import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";
import { usePhosphor } from "../usePhosphor.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { currentPlan, onPlan, type SpokenPlan } from "../speech.ts";
import { activation, type Gesture } from "../../wasm/engine.ts";
import { useSettings } from "../settings.ts";
import { core, mix, TEXT, V } from "../colors.ts";
import { beam, beamPts, blockLineH, label, LABEL_MIN, labelBlock, type LabelOpts, labelWidth, type Pt, seg, wrapLabel } from "../render/vector.ts";

/** rows of the score, coloured like the articulators on the face (lips pink, tongue green, soft palate white, glottis amber) */
const ROWS: { name: string; keys: string[]; color: string }[] = [
  { name: "Lips", keys: ["lipAp", "lipProt", "lipWidth", "labiodental"], color: V.pink },
  { name: "Tongue tip", keys: ["ttX", "ttY", "ttCurl", "lateral"], color: V.green },
  { name: "Tongue body", keys: ["tbX", "tbY", "root"], color: V.green },
  { name: "Soft palate", keys: ["velum"], color: V.white },
  { name: "Glottis", keys: ["abduction", "closure"], color: V.amber },
];

/**
 * the score's text: medium weight in a light tint of each row's colour. Thin strokes in the line
 * colours (at 9 px, 85%) all but vanished, worst on a phone
 */
const NAME: LabelOpts = { size: LABEL_MIN, weight: "m", ls: 0.14 };
const GESTURE: LabelOpts = { size: LABEL_MIN, weight: "m", align: "center", ls: 0.08 };

function rowOf(g: Gesture): number {
  const keys = Object.keys(g.targets);
  // vowel gestures touch body + lips; draw them on the body row
  if (keys.includes("tbX") && keys.includes("lipAp") && keys.length > 4) return 2;
  // tip-driven segments that also round the lips (/ɹ ʃ/) belong to the tongue-tip row
  if (keys.includes("ttX") || keys.includes("ttCurl")) return 1;
  for (let r = 0; r < ROWS.length; r++) if (keys.some((k) => ROWS[r].keys.includes(k))) return r;
  return -1;
}

/** Follow/zoom state for the score; the follow button in the screen header re-engages it. */
export const useScoreView = create<{ following: boolean; setFollowing: (v: boolean) => void }>((set) => ({
  following: true,
  setFollowing: (following) => set({ following }),
}));

/** Small round button beside the score title: follow the playhead again. */
export function ScoreFollowButton() {
  const following = useScoreView((s) => s.following);
  const setFollowing = useScoreView((s) => s.setFollowing);
  return (
    <button
      type="button"
      className={`score-follow${following ? " on" : ""}`}
      onClick={() => setFollowing(!following)}
      aria-label={following ? "Stop following the playhead" : "Follow the playhead"}
      aria-pressed={following}
      title={following ? "Stop following the playhead" : "Follow the playhead"}
    >
      <svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <circle cx="10" cy="10" r="5.2" />
        <path d="M10 1.8v3M10 15.2v3M1.8 10h3M15.2 10h3" />
        <circle cx="10" cy="10" r="1.2" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}

const clamp01 = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** current time on the plan's clock (s), or -1 when nothing is playing */
export function planNow(sp: SpokenPlan | null): number {
  const tele = engine.latest;
  if (!sp || sp.offset === null || !tele) return -1;
  return sp.cutAt ?? tele.t.clock - sp.offset;
}

/** Gestural score of the current utterance (Articulatory Phonology), with a live playhead. */
export function ScoreView() {
  const planRef = useRef<SpokenPlan | null>(currentPlan());
  const hanziReference = useSettings((s) => s.hanziReference);
  const following = useScoreView((s) => s.following);
  const setFollowing = useScoreView((s) => s.setFollowing);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState(0);
  const drag = useRef<{ x: number; pan: boolean; zoom: number; center: number; viewW: number; plotW: number; base0: number; base1: number } | null>(null);
  const view = useRef({ base0: 0, base1: 1, viewW: 1, center: 0, plotW: 1, zoom: 1 });
  const lastCenter = useRef(0);
  useEffect(() => onPlan((p) => (planRef.current = p)), []);
  useLayoutEffect(() => {
    if (!following) setCenter(lastCenter.current);
  }, [following]);
  const ref = usePhosphor(({ ctx, w, h }) => {
    const sp = planRef.current;
    const hanziChars = hanziReference ? sp?.hanzi ?? [] : [];
    const hasHanzi = hanziChars.some(Boolean) && !!sp?.syllables;
    // the rows start right after the longest name
    const left = 14 + Math.max(...ROWS.map((r) => labelWidth(ctx, r.name.toUpperCase(), NAME))) + 14;
    const right = w - 14, top = 18, bottom = h - (hasHanzi ? 44 : 26);
    const rowH = (bottom - top) / (ROWS.length + 1);
    ROWS.forEach((r, i) => label(ctx, r.name.toUpperCase(), 14, top + rowH * (i + 0.62), { ...NAME, color: core(r.color) }));
    label(ctx, "PITCH", 14, top + rowH * (ROWS.length + 0.62), { ...NAME, color: core(V.amber) });
    for (let i = 1; i <= ROWS.length + 1; i++) seg(ctx, left, top + rowH * i, right, top + rowH * i, V.frame, 1);
    if (!sp) {
      // on black over the rules, wrapped to the score's width
      const msg = "SPEAK SOMETHING TO SEE ITS GESTURES: WHICH ARTICULATOR MOVES, WHEN, AND HOW THEY OVERLAP.";
      const cy = (top + bottom) / 2;
      const bh = wrapLabel(ctx, msg, right - left - 16, { size: LABEL_MIN, ls: 0.12 }).length * blockLineH(10) + 8;
      ctx.fillStyle = "#000";
      ctx.fillRect(left, cy - bh / 2, right - left, bh);
      labelBlock(ctx, msg, left + 8, cy, right - left - 16, { size: LABEL_MIN, color: TEXT.secondary, ls: 0.12 });
      return;
    }
    const plan = sp.plan;
    const base0 = -0.05, base1 = plan.end + 0.15;
    const baseW = base1 - base0;
    const viewW = baseW / zoom;
    const now = planNow(sp);
    const followed = following ? (now >= 0 ? clamp01(now, base0 + viewW / 2, base1 - viewW / 2) : base0 + viewW / 2) : clamp01(center, base0 + viewW / 2, base1 - viewW / 2);
    if (following) lastCenter.current = followed;
    const v0 = followed - viewW / 2, v1 = followed + viewW / 2;
    view.current = { base0, base1, viewW, center: followed, plotW: right - left, zoom };
    const X = (t: number) => left + ((t - v0) / viewW) * (right - left);
    const f0s: { t: number; f: number }[] = [];
    const drawnLabels: { text: string; x: number; y: number; w: number }[] = [];
    for (const g of plan.gestures) {
      if (g.targets.f0 !== undefined) {
        f0s.push({ t: (g.t0 + g.t1) / 2, f: g.targets.f0 });
        continue;
      }
      const r = rowOf(g);
      if (r < 0) continue;
      const yb = top + rowH * (r + 1) - 3, yt = top + rowH * r + 7;
      const x0 = X(g.t0 - g.rampIn), xa = X(g.t0), xb = X(g.t1), x1 = X(g.t1 + g.rampOut);
      const isVowel = r === 2 && Object.keys(g.targets).length > 4;
      const act = now >= g.t0 - g.rampIn && now <= g.t1 + g.rampOut ? activation(g, now) : 0;
      // a gesture is a trapezoid: ramp in, plateau, ramp out
      const p = new Path2D();
      p.moveTo(x0, yb);
      p.lineTo(xa, yt);
      p.lineTo(xb, yt);
      p.lineTo(x1, yb);
      beam(ctx, p, ROWS[r].color, act > 0.05 ? 1.5 : 1.1, { alpha: act > 0.05 ? 0.6 + 0.4 * act : isVowel ? 0.42 : 0.75, hot: act > 0.5 });
      const lbl = g.label === "aspiration" || g.label === "voiceless" ? "OPEN" : g.label === "velum" ? "LOWERED" : g.label;
      // only inside its own trapezoid (a wider label ran over the sides and its neighbours);
      // a consonant can have several overlapping gestures (the velar fricative splits tbX/tbY),
      // so draw its label once rather than one copy per gesture
      if (lbl) {
        const lw = labelWidth(ctx, lbl, GESTURE);
        const lx = (xa + xb) / 2, ly = yb - 4;
        const clash = drawnLabels.some((d) => d.text === lbl && Math.abs(d.x - lx) < (d.w + lw) / 2 && Math.abs(d.y - ly) < 3);
        if (lw <= x1 - x0 - 6 && !clash) {
          label(ctx, lbl, lx, ly, { ...GESTURE, color: isVowel && act < 0.05 ? mix(core(ROWS[r].color), "#000000", 0.25) : core(ROWS[r].color) });
          drawnLabels.push({ text: lbl, x: lx, y: ly, w: lw });
        }
      }
    }
    // the pitch contour
    if (f0s.length) {
      f0s.sort((a, b) => a.t - b.t);
      const fmin = Math.min(...f0s.map((q) => q.f)) * 0.92, fmax = Math.max(...f0s.map((q) => q.f)) * 1.08;
      const yb = top + rowH * (ROWS.length + 1) - 4, ya = top + rowH * ROWS.length + 6;
      const pts: Pt[] = f0s.map((q) => [X(q.t), yb - ((q.f - fmin) / Math.max(1, fmax - fmin)) * (yb - ya)]);
      beamPts(ctx, pts, V.amber, 1.3);
      const lastP = pts[pts.length - 1];
      label(ctx, `${Math.round(f0s[f0s.length - 1].f)} HZ`, lastP[0] + 6, lastP[1] + 3, { size: LABEL_MIN, color: core(V.amber), weight: "m", ls: 0.1 });
    }
    // segments along the bottom
    let lastRight = -Infinity;
    for (const s of plan.segments) {
      const x = X((s.t0 + s.t1) / 2);
      if (x - 6 < lastRight) continue;
      lastRight = x + 6;
      const on = now >= s.t0 && now < s.t1;
      seg(ctx, X(s.t0), bottom + 2, X(s.t0), bottom + 6, V.blueDim, 1);
      label(ctx, s.ipa, x, hasHanzi ? h - 26 : h - 8, { size: 12, color: on ? V.white : TEXT.primary, align: "center", ls: 0 });
    }
    // the Chinese reference: a character under each syllable's span
    if (hasHanzi && sp?.syllables) {
      ctx.save();
      ctx.font = '12px "Noto Sans CJK SC", "Microsoft YaHei", "PingFang SC", "SimHei", sans-serif';
      ctx.fillStyle = V.blue;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      sp.syllables.forEach((syl, i) => {
        const ch = hanziChars[i];
        if (!ch) return;
        seg(ctx, X(syl.t0), h - 21, X(syl.t1), h - 21, V.blueDim, 1);
        ctx.fillText(ch, X((syl.t0 + syl.t1) / 2), h - 6);
      });
      ctx.restore();
    }
    // playhead
    if (now >= v0 && now <= v1) {
      const x = X(now);
      seg(ctx, x, top - 4, x, bottom, V.white, 1.2, { hot: true });
      const tri = new Path2D();
      tri.moveTo(x - 5, top - 10);
      tri.lineTo(x + 5, top - 10);
      tri.lineTo(x, top - 3);
      tri.closePath();
      beam(ctx, tri, V.white, 1.1);
      const timeLabel = `${Math.max(0, now).toFixed(2)} S`;
      const timeW = labelWidth(ctx, timeLabel, { size: LABEL_MIN, ls: 0.12 });
      const atRight = x + 8 + timeW > w - 2;
      label(ctx, timeLabel, atRight ? x - 8 : x + 8, top - 4, { size: LABEL_MIN, color: mix(V.white, "#000000", 0.2), ls: 0.12, align: atRight ? "right" : "left" });
    }
  });
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.button !== 2) return;
    e.preventDefault();
    const v = view.current;
    // right-drag, or left-drag with ctrl/meta, pans the time view; plain left-drag zooms.
    const pan = e.button === 2 || e.ctrlKey || e.metaKey;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, pan, zoom, center: v.center, viewW: v.viewW, plotW: v.plotW, base0: v.base0, base1: v.base1 };
    if (pan) setFollowing(false);
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const d = drag.current, v = view.current;
    if (!d || !v) return;
    const dx = e.clientX - d.x;
    if (d.pan) {
      const lo = d.base0 + d.viewW / 2, hi = d.base1 - d.viewW / 2;
      setCenter(clamp01(d.center - (dx * d.viewW) / Math.max(1, d.plotW), lo, hi));
    } else {
      setZoom(clamp01(d.zoom * Math.exp(dx / 180), 1, 12));
    }
  };
  const onUp = () => {
    drag.current = null;
  };
  // React's onWheel is passive; attach natively so wheel zoom does not scroll the page.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => clamp01(z * Math.exp(-e.deltaY * 0.0015), 1, 12));
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [ref]);

  return (
    <canvas
      ref={ref}
      className="score-canvas"
      data-zoom={zoom.toFixed(2)}
      aria-label="Gestural score of the current utterance: which articulator moves, when, and how they overlap"
      role="img"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onLostPointerCapture={onUp}
      onContextMenu={(e) => e.preventDefault()}
    />
  );
}
