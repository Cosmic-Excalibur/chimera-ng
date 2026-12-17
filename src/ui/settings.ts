import { create } from "zustand";

/** A custom tone in the editor: five-level notation or a drawn curve. */
export interface TonePoint {
  t: number;
  level: number;
}
export interface CustomTone {
  id: string;
  name: string;
  mode: "levels" | "curve";
  /** five-level notation, e.g. 55 or 214 */
  levels: string;
  points: TonePoint[];
  /** how the editor joins the sample points */
  curve: "linear" | "bezier";
}

/** The levels the engine needs: equal time steps from the first sample to the last. */
export function toneLevels(tone: Pick<CustomTone, "mode" | "levels" | "points" | "curve">): number[] {
  if (tone.mode === "levels") {
    const digits = [...tone.levels].map(Number).filter((n) => Number.isFinite(n) && n > 0);
    return digits.length ? digits : [3];
  }
  const pts = [...tone.points].sort((a, b) => a.t - b.t);
  if (!pts.length) return [3];
  if (pts.length === 1) return [pts[0].level];
  const at = (x: number) => {
    if (x <= pts[0].t) return pts[0].level;
    if (x >= pts[pts.length - 1].t) return pts[pts.length - 1].level;
    let i = 0;
    while (i < pts.length - 2 && x > pts[i + 1].t) i++;
    const a = pts[i], b = pts[i + 1];
    const u = (x - a.t) / Math.max(1e-9, b.t - a.t);
    if (tone.curve === "linear") return a.level + (b.level - a.level) * u;
    // Catmull–Rom/Hermite through the sample points: a smooth Bezier-like curve
    const p0 = pts[Math.max(0, i - 1)], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const m0 = ((b.level - p0.level) / Math.max(1e-9, b.t - p0.t)) * (b.t - a.t);
    const m1 = ((p3.level - a.level) / Math.max(1e-9, p3.t - a.t)) * (b.t - a.t);
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * a.level + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b.level + (u3 - u2) * m1;
  };
  const N = 33;
  return Array.from({ length: N }, (_, k) => at(k / (N - 1)));
}

interface SettingsState {
  vowelTransitions: boolean;
  hanziReference: boolean;
  breathyFlow: boolean;
  customTones: CustomTone[];
  setVowelTransitions: (v: boolean) => void;
  setHanziReference: (v: boolean) => void;
  setBreathyFlow: (v: boolean) => void;
  addTone: () => void;
  editTone: (id: string, patch: Partial<CustomTone>) => void;
  removeTone: (id: string) => void;
}

const KEY = "chimera-ng-settings";
const initial = { vowelTransitions: true, hanziReference: false, breathyFlow: false, customTones: [] as CustomTone[] };
function kept() {
  try {
    const k = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<typeof initial> | null;
    return {
      vowelTransitions: typeof k?.vowelTransitions === "boolean" ? k.vowelTransitions : initial.vowelTransitions,
      hanziReference: typeof k?.hanziReference === "boolean" ? k.hanziReference : initial.hanziReference,
      breathyFlow: typeof k?.breathyFlow === "boolean" ? k.breathyFlow : initial.breathyFlow,
      customTones: Array.isArray(k?.customTones) ? (k.customTones as CustomTone[]) : initial.customTones,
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
  setBreathyFlow: (v) => set({ breathyFlow: v }),
  addTone: () => set({ customTones: [...get().customTones, { id: newId(), name: "新声调", mode: "levels", levels: "55", curve: "linear", points: [{ t: 0, level: 5 }, { t: 0.25, level: 5 }, { t: 0.5, level: 4 }, { t: 0.75, level: 3 }, { t: 1, level: 2 }] }] }),
  editTone: (id, patch) => set({ customTones: get().customTones.map((t) => (t.id === id ? { ...t, ...patch } : t)) }),
  removeTone: (id) => set({ customTones: get().customTones.filter((t) => t.id !== id) }),
}));
useSettings.subscribe((s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify({ vowelTransitions: s.vowelTransitions, hanziReference: s.hanziReference, breathyFlow: s.breathyFlow, customTones: s.customTones }));
  } catch {
    // no storage: the session still works
  }
});
