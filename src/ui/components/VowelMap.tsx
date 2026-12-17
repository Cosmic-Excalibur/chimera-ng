import { useEffect, useRef, useState } from "react";
import { usePhosphor } from "../usePhosphor.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { useStore } from "../store.ts";
import { blendLog, sameBody, type BodyMix } from "../body.ts";
import { useModel } from "../useModel.ts";
import { VoiceModel } from "../analysis.ts";
import { TEXT, V } from "../colors.ts";
import { beamPts, handle, ipaGlyph, label, LABEL_MIN, type Pt, seg } from "../render/vector.ts";
import { nearestVowel } from "./AnatomyView.tsx";

/**
 * Vowel map in the phonetician's orientation: F2 decreasing left→right, F1 increasing downward.
 * Calibrated vowels are plotted where this body actually produces them; dragging morphs the
 * articulation between them; the green ring is the live tract's measured (F1, F2), with a trail.
 */
export function VowelMap() {
  const model = useModel();
  const dragging = useRef(false);
  const panning = useRef<{ x: number; y: number; u: number; v: number } | null>(null);
  /** wheel zoom: centre in base-range fractions (0..1), and the zoom factor */
  const [view, setView] = useState({ zoom: 1, u: 0.5, v: 0.5 });
  const range = () => {
    const b = useStore.getState().body;
    const at = (male: number, female: number, child: number) => blendLog(b, { male, female, child });
    return { f1: [at(230, 280, 300), at(950, 1150, 1250)], f2: [at(700, 800, 900), at(2700, 3200, 3500)] };
  };
  const viewBounds = () => {
    const s = 1 / view.zoom;
    return { s, u0: Math.min(1 - s, Math.max(0, view.u - s / 2)), v0: Math.min(1 - s, Math.max(0, view.v - s / 2)) };
  };
  const toXY = (F1: number, F2: number, w: number, h: number) => {
    const r = range();
    const pad = 18;
    const { s, u0, v0 } = viewBounds();
    const baseU = (Math.log(r.f2[1]) - Math.log(F2)) / (Math.log(r.f2[1]) - Math.log(r.f2[0]));
    const baseV = (Math.log(F1) - Math.log(r.f1[0])) / (Math.log(r.f1[1]) - Math.log(r.f1[0]));
    return { x: pad + ((baseU - u0) / s) * (w - 2 * pad), y: pad + ((baseV - v0) / s) * (h - 2 * pad) };
  };
  const fromXY = (x: number, y: number, w: number, h: number) => {
    const r = range();
    const pad = 18;
    const { s, u0, v0 } = viewBounds();
    const baseU = u0 + Math.min(1, Math.max(0, (x - pad) / (w - 2 * pad))) * s;
    const baseV = v0 + Math.min(1, Math.max(0, (y - pad) / (h - 2 * pad))) * s;
    const F2 = Math.exp(Math.log(r.f2[1]) - baseU * (Math.log(r.f2[1]) - Math.log(r.f2[0])));
    const F1 = Math.exp(Math.log(r.f1[0]) + baseV * (Math.log(r.f1[1]) - Math.log(r.f1[0])));
    return { F1, F2 };
  };
  /** recent (F1, F2) of the live tract, so the trail survives resizes and fades out */
  const trail = useRef<{ F1: number; F2: number; t: number; body: BodyMix }[]>([]);
  const ref = usePhosphor(({ ctx, w, h }) => {
    const m = model.current;
    if (!m) return;
    const st = useStore.getState();
    // vowel trapezoid guide, like a border on a map
    const corners = [toXY(300, 2500, w, h), toXY(320, 850, w, h), toXY(720, 1050, w, h), toXY(780, 1650, w, h)];
    beamPts(ctx, corners.map((p) => [p.x, p.y] as Pt), V.blueDim, 1, { close: true, alpha: 0.9 });
    const tele = engine.latest && sameBody(engine.latest.body, st.body) ? engine.latest : null;
    const a = tele ? VoiceModel.articFromArray(tele.t.artic) : st.artic;
    const fm = m.transfer(a).formants;
    const live = fm.length >= 2 ? toXY(fm[0], fm[1], w, h) : null;
    const near = fm.length >= 2 ? nearestVowel(m, fm[0], fm[1]) : "";
    for (const v of m.vowels) {
      if (v.ipa === near && live) continue;
      const p = toXY(v.F1, v.F2, w, h);
      ipaGlyph(ctx, p.x, p.y + 5, v.ipa, 15, TEXT.secondary);
    }
    if (live) {
      // where the tongue has been: a trail of the last 1.5 s, fading with age
      const now = performance.now();
      const tr = (trail.current = trail.current.filter((p) => sameBody(p.body, st.body) && now - p.t < 1500));
      const last = tr[tr.length - 1];
      if (!last || Math.abs(Math.log(last.F1 / fm[0])) + Math.abs(Math.log(last.F2 / fm[1])) > 0.004) tr.push({ F1: fm[0], F2: fm[1], t: now, body: st.body });
      for (let i = 1; i < tr.length; i++) {
        const p0 = toXY(tr[i - 1].F1, tr[i - 1].F2, w, h), p1 = toXY(tr[i].F1, tr[i].F2, w, h);
        seg(ctx, p0.x, p0.y, p1.x, p1.y, V.green, 1.2, { alpha: 0.7 * (1 - (now - tr[i].t) / 1500) });
      }
      handle(ctx, live.x, live.y, V.green, 8);
      ipaGlyph(ctx, live.x + 20, live.y - 8, near, 17, V.green);
    }
    label(ctx, "F2", w - 6, h - 5, { size: LABEL_MIN, color: TEXT.secondary, align: "right", ls: 0.1 });
    label(ctx, "F1", 4, h - 5, { size: LABEL_MIN, color: TEXT.secondary, ls: 0.1 });
  });

  const apply = (e: React.PointerEvent) => {
    const m = model.current;
    if (!m) return;
    const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const { F1, F2 } = fromXY(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
    useStore.getState().setArtic(m.articForFormants(F1, F2), true);
  };

  // React's onWheel is passive; attach natively so wheel zoom does not scroll the page.
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = c.getBoundingClientRect();
      const pad = 18;
      const localU = Math.min(1, Math.max(0, (e.clientX - rect.left - pad) / (rect.width - 2 * pad)));
      const localV = Math.min(1, Math.max(0, (e.clientY - rect.top - pad) / (rect.height - 2 * pad)));
      setView((prev) => {
        const zoom = Math.min(8, Math.max(1, prev.zoom * Math.exp(-e.deltaY * 0.0015)));
        const s = 1 / prev.zoom, s2 = 1 / zoom;
        const u0 = Math.min(1 - s, Math.max(0, prev.u - s / 2)), v0 = Math.min(1 - s, Math.max(0, prev.v - s / 2));
        const baseU = u0 + localU * s, baseV = v0 + localV * s;
        const center = (base: number, local: number, sNext: number) => Math.min(1 - sNext / 2, Math.max(sNext / 2, base - local * sNext + sNext / 2));
        return { zoom, u: center(baseU, localU, s2), v: center(baseV, localV, s2) };
      });
    };
    c.addEventListener("wheel", onWheel, { passive: false });
    return () => c.removeEventListener("wheel", onWheel);
  }, [ref]);

  return (
    <canvas
      ref={ref}
      className="vowel-map"
      data-zoom={view.zoom.toFixed(2)}
      data-view={`${view.u.toFixed(3)},${view.v.toFixed(3)}`}
      onPointerDown={(e) => {
        if (e.button === 2) {
          e.preventDefault();
          panning.current = { x: e.clientX, y: e.clientY, u: view.u, v: view.v };
          (e.target as Element).setPointerCapture(e.pointerId);
          return;
        }
        if (e.button !== 0) return;
        e.preventDefault();
        dragging.current = true;
        (e.target as Element).setPointerCapture(e.pointerId);
        apply(e);
      }}
      onPointerMove={(e) => {
        const p = panning.current;
        if (p) {
          const r = (e.currentTarget as HTMLCanvasElement).getBoundingClientRect();
          const s = 1 / view.zoom;
          const du = ((e.clientX - p.x) / Math.max(1, r.width - 36)) * s;
          const dv = ((e.clientY - p.y) / Math.max(1, r.height - 36)) * s;
          const center = (c: number) => Math.min(1 - s / 2, Math.max(s / 2, c));
          setView((v) => ({ ...v, u: center(p.u - du), v: center(p.v - dv) }));
          return;
        }
        if (dragging.current) apply(e);
      }}
      onPointerUp={() => { dragging.current = false; panning.current = null; }}
      onPointerCancel={() => { dragging.current = false; panning.current = null; }}
      onContextMenu={(e) => e.preventDefault()}
      aria-label="Vowel map. Drag to morph between vowels; scroll to zoom; right-drag to pan."
      role="slider"
      aria-valuetext="vowel position"
    />
  );
}
