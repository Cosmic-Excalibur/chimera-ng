import { create } from "zustand";

/** A custom tone in the editor: five-level notation or a drawn curve. */
export interface TonePoint {
  t: number;
  level: number;
}
/** A cubic Bezier segment's two control points, in the same time/level space as the samples. */
export interface ToneControls {
  c1: TonePoint;
  c2: TonePoint;
}
export interface CustomTone {
  id: string;
  name: string;
  mode: "levels" | "curve";
  /** five-level notation, e.g. 55 or 214 */
  levels: string;
  points: TonePoint[];
  /** one pair of Bezier control points per gap between samples */
  controls?: ToneControls[];
}

const sortedPoints = (points: TonePoint[]) => [...points].sort((a, b) => a.t - b.t);

/** The straight-line control points for one gap: at 1/3 and 2/3 of the way from a to b. */
export function straightControls(a: TonePoint, b: TonePoint): ToneControls {
  const at = (u: number) => ({ t: a.t + (b.t - a.t) * u, level: a.level + (b.level - a.level) * u });
  return { c1: at(1 / 3), c2: at(2 / 3) };
}

/** The default curve: three flat level-3 samples. */
export function defaultTonePoints(): TonePoint[] {
  return [{ t: 0, level: 3 }, { t: 0.5, level: 3 }, { t: 1, level: 3 }];
}

/** The name of a copy: `name_2`, or `name_(n+1)` when the name already ends in `_n`. */
export function duplicateToneName(name: string): string {
  const trimmed = name.trim();
  const suffix = /^(.*)_(\d+)$/.exec(trimmed);
  return suffix ? `${suffix[1]}_${Number(suffix[2]) + 1}` : `${trimmed}_2`;
}

/** Old curve-mode tones (Catmull-Rom through the samples) keep their shape as Bezier handles. */
function legacyBezierControls(points: TonePoint[]): ToneControls[] {
  const pts = sortedPoints(points);
  return pts.slice(0, -1).map((a, i) => {
    const b = pts[i + 1];
    const p0 = pts[Math.max(0, i - 1)], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const dt = b.t - a.t;
    const m0 = ((b.level - p0.level) / Math.max(1e-9, b.t - p0.t)) * dt;
    const m1 = ((p3.level - a.level) / Math.max(1e-9, p3.t - a.t)) * dt;
    return { c1: { t: a.t + dt / 3, level: a.level + m0 / 3 }, c2: { t: b.t - dt / 3, level: b.level - m1 / 3 } };
  });
}

/** Controls for every gap; missing or stale old data falls back to straight lines. */
export function normalizedControls(points: TonePoint[], controls?: ToneControls[]): ToneControls[] {
  const pts = sortedPoints(points);
  return pts.slice(0, -1).map((a, i) => {
    const b = pts[i + 1];
    const old = controls?.[i];
    if (!old) return straightControls(a, b);
    const clampT = (v: number) => Math.min(b.t, Math.max(a.t, v));
    return {
      c1: { t: clampT(old.c1.t), level: old.c1.level },
      c2: { t: clampT(old.c2.t), level: old.c2.level },
    };
  });
}

const bezier = (a: number, b: number, c: number, d: number, u: number) => {
  const v = 1 - u;
  return v * v * v * a + 3 * v * v * u * b + 3 * v * u * u * c + u * u * u * d;
};

/** Solve x(u) on one cubic Bezier segment; control times stay inside the samples, so x rises. */
function bezierU(x: number, a: TonePoint, c1: TonePoint, c2: TonePoint, b: TonePoint): number {
  let lo = 0, hi = 1;
  for (let k = 0; k < 32; k++) {
    const u = (lo + hi) / 2;
    if (bezier(a.t, c1.t, c2.t, b.t, u) < x) lo = u;
    else hi = u;
  }
  return (lo + hi) / 2;
}

/** The levels the engine needs: equal time steps from the first sample to the last. */
export function toneLevels(tone: Pick<CustomTone, "mode" | "levels" | "points" | "controls">): number[] {
  if (tone.mode === "levels") {
    const digits = [...tone.levels].map(Number).filter((n) => Number.isFinite(n) && n > 0);
    return digits.length ? digits : [3];
  }
  const pts = sortedPoints(tone.points);
  if (!pts.length) return [3];
  if (pts.length === 1) return [pts[0].level];
  const controls = normalizedControls(pts, tone.controls);
  const at = (x: number) => {
    if (x <= pts[0].t) return pts[0].level;
    if (x >= pts[pts.length - 1].t) return pts[pts.length - 1].level;
    let i = 0;
    while (i < pts.length - 2 && x > pts[i + 1].t) i++;
    const a = pts[i], b = pts[i + 1], c = controls[i];
    if (!c) return a.level;
    const u = bezierU(x, a, c.c1, c.c2, b);
    return bezier(a.level, c.c1.level, c.c2.level, b.level, u);
  };
  const N = 33;
  return Array.from({ length: N }, (_, k) => at(k / (N - 1)));
}

interface SettingsState {
  vowelTransitions: boolean;
  hanziReference: boolean;
  customTones: CustomTone[];
  setVowelTransitions: (v: boolean) => void;
  setHanziReference: (v: boolean) => void;
  addTone: () => void;
  editTone: (id: string, patch: Partial<CustomTone>) => void;
  duplicateTone: (id: string) => void;
  removeTone: (id: string) => void;
}

const KEY = "chimera-ng-settings";
const initial = { vowelTransitions: true, hanziReference: false, customTones: [] as CustomTone[] };
function kept() {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<typeof initial> | null;
    return {
      vowelTransitions: typeof k?.vowelTransitions === "boolean" ? k.vowelTransitions : initial.vowelTransitions,
      hanziReference: typeof k?.hanziReference === "boolean" ? k.hanziReference : initial.hanziReference,
      customTones: Array.isArray(k?.customTones)
        ? (k.customTones as (CustomTone & { curve?: "linear" | "bezier" })[]).map((t) => {
            const points = Array.isArray(t.points) ? t.points : [];
            const controls = t.controls
              ? normalizedControls(points, t.controls)
              : t.curve === "bezier"
                ? normalizedControls(points, legacyBezierControls(points))
                : normalizedControls(points);
            return { id: t.id, name: t.name, mode: t.mode === "curve" ? "curve" : "levels", levels: t.levels ?? "55", points, controls } as CustomTone;
          })
        : initial.customTones,
    };
  } catch {
    return initial;
  }
}
const atLoad = kept();
const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `tone-${Date.now()}-${Math.random().toString(36).slice(2)}`);

export const useSettings = create<SettingsState>((set, get) => ({
  ...atLoad,
  setVowelTransitions: (v) => set({ vowelTransitions: v }),
  setHanziReference: (v) => set({ hanziReference: v }),
  addTone: () => {
    const points = defaultTonePoints();
    set({ customTones: [...get().customTones, { id: newId(), name: "新声调", mode: "levels", levels: "33", points, controls: normalizedControls(points) }] });
  },
  editTone: (id, patch) => set({ customTones: get().customTones.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),
  duplicateTone: (id) =>
    set((state) => {
      const original = state.customTones.find((t) => t.id === id);
      if (!original) return {};
      const copy: CustomTone = {
        ...original,
        id: newId(),
        name: duplicateToneName(original.name),
        points: original.points.map((p) => ({ ...p })),
        controls: original.controls?.map((c) => ({ c1: { ...c.c1 }, c2: { ...c.c2 } })),
      };
      return { customTones: [...state.customTones, copy] };
    }),
  removeTone: (id) => set({ customTones: get().customTones.filter((t) => t.id !== id) }),
}));
useSettings.subscribe((s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ vowelTransitions: s.vowelTransitions, hanziReference: s.hanziReference, customTones: s.customTones }));
  } catch {
    // no storage: the session still works
  }
});
