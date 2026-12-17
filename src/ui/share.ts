/**
 * Shareable state: a URL carries the current tab's content, and opening it puts that content
 * back. The link uses short named parameters and comma-separated arrays, so it stays short
 * without hiding the names:
 *
 *   ?v=1&m=play&l=en&b=0.12,0&s=...&a=...&f=0&u=0.87&w=01010&t=...
 *
 * Numbers are cut, not rounded, at two decimals. After parsing, the share parameters are removed
 * with `history.replaceState`, so a refresh does not overwrite whatever the user changed since.
 */
import { inPlugin } from "../audio/pluginBridge.ts";
import { TUNES } from "../song/tunes.ts";
import type { BeatStep, BodyMix, HumanArtic, Lang, VoiceSource } from "../wasm/engine.ts";
import { useSing } from "./singing.ts";
import { useSpeech } from "./speech.ts";
import { useStore, type Mode, type ViewOptions } from "./store.ts";

const MODES: readonly Mode[] = ["play", "speak", "sing", "bestiary", "beatbox", "learn", "settings"];
const LANGS: readonly Lang[] = ["en", "tr", "fi"];

const isMode = (v: string | null): v is Mode => v !== null && (MODES as readonly string[]).includes(v);
const isLang = (v: string | null): v is Lang => v !== null && (LANGS as readonly string[]).includes(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** URL numbers keep two decimals and are cut toward zero, not rounded. */
const DECIMALS = 2;
const Q = 10 ** DECIMALS;
const cut = (x: number): number => (Number.isFinite(x) ? Math.trunc(x * Q) / Q : x);

function quantize(v: unknown): unknown {
  if (typeof v === "number") return cut(v);
  if (Array.isArray(v)) return v.map(quantize);
  if (isRecord(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, quantize(x)]));
  return v;
}

function json(s: string | null): unknown {
  if (!s) return null;
  try {
    return quantize(JSON.parse(s));
  } catch {
    return null;
  }
}

function num(s: string | null): number | null {
  if (s === null || s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? cut(n) : null;
}

function nums(s: string | null): number[] | null {
  if (s === null || s.trim() === "") return null;
  const v = s.split(",").map(Number);
  return v.every(Number.isFinite) ? v.map(cut) : null;
}

function bits(s: string | null, n: number): boolean[] | null {
  if (s === null || s.length !== n) return null;
  return [...s].map((c) => c === "1");
}

/* positional keys: named parameters with compact values */

const SOURCE_KEYS = ["f0", "glide", "pressure", "breathiness", "tension", "fry", "roughness", "vibratoDepth", "vibratoRate", "drift", "voiced", "brightness"] as const;
const ARTIC_KEYS = ["jaw", "tbX", "tbY", "ttX", "ttY", "ttCurl", "root", "lipAp", "lipProt", "lipWidth", "labiodental", "velum", "larynx", "epilarynx", "ventricular", "lateral", "dorsum"] as const;
const VIEW_KEYS = ["pressure", "particles", "grid", "calipers", "threeD"] as const;

/** Beatbox steps: `id.note.accent` entries joined by `;`; empty steps are empty entries. */
function stepsParam(steps: (BeatStep | null)[]): string {
  return steps
    .map((s) => (s === null ? "" : `${s.id}${s.note !== undefined ? `.${cut(s.note)}` : ""}${s.accent !== undefined ? `.${cut(s.accent)}` : ""}`))
    .join(";");
}

function parseSteps(s: string): (BeatStep | null)[] {
  return s.split(";").map((x) => {
    if (!x) return null;
    const [id, note, accent] = x.split(".");
    if (!id) return null;
    const step: BeatStep = { id };
    if (note && Number.isFinite(Number(note))) step.note = cut(Number(note));
    if (accent && Number.isFinite(Number(accent))) step.accent = cut(Number(accent));
    return step;
  });
}

/** Apply the short named form. */
function applyNamed(q: URLSearchParams): void {
  const st = useStore.getState();
  const mode = q.get("m");
  if (isMode(mode)) st.setMode(mode);
  const lang = q.get("l");
  if (isLang(lang)) useSing.getState().setLang(lang);

  const b = nums(q.get("b"));
  if (b && b.length >= 2) st.setBody({ female: clamp(b[0], 0, 1), child: clamp(b[1], 0, 1) } as BodyMix);

  const src = nums(q.get("s"));
  if (src && src.length === SOURCE_KEYS.length) {
    const source: Partial<VoiceSource> = {};
    SOURCE_KEYS.forEach((k, i) => {
      if (k === "voiced") source.voiced = src[i] !== 0;
      else source[k] = src[i];
    });
    st.setSource(source);
  }

  const art = nums(q.get("a"));
  if (art && art.length === ARTIC_KEYS.length) {
    const artic: Partial<HumanArtic> = {};
    ARTIC_KEYS.forEach((k, i) => {
      artic[k] = art[i];
    });
    st.setArtic(artic);
  }
  const f = q.get("f");
  if (f !== null) st.setArtic({}, f === "1");

  const volume = num(q.get("u"));
  if (volume !== null) st.setVolume(clamp(volume, 0, 1));

  const view = bits(q.get("w"), VIEW_KEYS.length);
  if (view) {
    const v: Partial<ViewOptions> = {};
    VIEW_KEYS.forEach((k, i) => {
      v[k] = view[i];
    });
    st.setView(v);
  }

  const p = nums(q.get("p"));
  if (p && p.length >= 4) {
    useSpeech.getState().edit({
      ipa: p[2] === 0 && p[1] === 0 && p[0] !== 0,
      chinese: p[2] !== 0 || p[1] !== 0,
      xsampa: p[2] !== 0,
      rate: clamp(p[3], 0.5, 1.8),
    });
  }

  const g = q.get("g");
  if (g) {
    const [tune, tempo, key, vibrato] = g.split(",");
    useSing.setState({
      ...(tune && TUNES.some((t) => t.id === tune) ? { tune } : {}),
      ...(Number.isFinite(Number(tempo)) ? { tempo: clamp(cut(Number(tempo)), 0.5, 1.5) } : {}),
      ...(Number.isFinite(Number(key)) ? { key: clamp(Math.round(Number(key)), -12, 12) } : {}),
      ...(Number.isFinite(Number(vibrato)) ? { vibrato: clamp(cut(Number(vibrato)), 0, 100) } : {}),
    });
  }

  const creature = q.get("c");
  if (creature) st.setCreature(creature);
  const keyCall = q.get("kc");
  if (keyCall !== null) st.setKeyCall(keyCall || null);
  const cparams = q.get("q");
  if (cparams) {
    for (const pair of cparams.split(";")) {
      const [key, value] = pair.split(":");
      const n = Number(value);
      if (key && Number.isFinite(n)) st.setCParam(key, cut(n));
    }
  }

  const d = q.get("d");
  const bpm = num(q.get("bpm"));
  const swing = num(q.get("swing"));
  const preset = q.get("preset");
  const mic = q.get("mic");
  if (d !== null || bpm !== null || swing !== null || mic !== null) {
    const bst = useStore.getState();
    if (d !== null) bst.setBeatSteps(parseSteps(d), preset);
    if (bpm !== null || swing !== null) bst.setBeatTempo({ ...(bpm !== null ? { bpm: clamp(bpm, 40, 240) } : {}), ...(swing !== null ? { swing: clamp(swing, 0, 1) } : {}) });
    if (mic !== null) bst.setMic(mic === "1");
    bst.setBeatPlaying(false);
  }
}

/** The old named-parameter form: still accepted so older links keep working. */
function applyLegacy(q: URLSearchParams): void {
  const mode = q.get("mode");
  if (isMode(mode)) useStore.getState().setMode(mode);

  const st = useStore.getState();
  const body = json(q.get("body"));
  if (isRecord(body)) st.setBody(body as unknown as typeof st.body);
  const source = json(q.get("source"));
  if (isRecord(source)) st.setSource(source as unknown as Partial<typeof st.source>);
  const artic = json(q.get("artic"));
  if (isRecord(artic)) {
    const tipFree = q.get("tipFree") === null ? st.tipFree : q.get("tipFree") === "1";
    st.setArtic(artic as unknown as Partial<typeof st.artic>, tipFree);
  }
  const volume = num(q.get("volume"));
  if (volume !== null) st.setVolume(clamp(volume, 0, 1));
  const view = json(q.get("view"));
  if (isRecord(view)) st.setView(view as unknown as Partial<typeof st.view>);

  const lang = q.get("lang");
  if (isLang(lang)) useSing.getState().setLang(lang);

  const text = q.get("text");
  const ipa = q.get("ipa") === "1";
  const chinese = q.get("chinese") === "1";
  const xsampa = q.get("xsampa") === "1";
  const rate = num(q.get("rate"));
  if (text !== null || ipa || chinese || xsampa || rate !== null) {
    useSpeech.getState().edit({
      ...(text !== null ? { text } : {}),
      ...(xsampa ? { xsampa: true, chinese: true, ipa: false } : chinese ? { chinese: true, xsampa: false, ipa: false } : ipa ? { ipa: true, xsampa: false, chinese: false } : {}),
      ...(rate !== null ? { rate: clamp(rate, 0.5, 1.8) } : {}),
    });
  }

  const lyrics = q.get("lyrics");
  const tune = q.get("tune");
  const tempo = num(q.get("tempo"));
  const key = num(q.get("key"));
  const vibrato = num(q.get("vibrato"));
  if (lyrics !== null) useSing.getState().setLyrics(lyrics);
  if (tune !== null || tempo !== null || key !== null || vibrato !== null) {
    useSing.setState({
      ...(tune !== null && TUNES.some((t) => t.id === tune) ? { tune } : {}),
      ...(tempo !== null ? { tempo: clamp(tempo, 0.5, 1.5) } : {}),
      ...(key !== null ? { key: clamp(Math.round(key), -12, 12) } : {}),
      ...(vibrato !== null ? { vibrato: clamp(vibrato, 0, 100) } : {}),
    });
  }

  const creature = q.get("creature");
  if (creature) useStore.getState().setCreature(creature);
  const cparams = json(q.get("cparams"));
  if (isRecord(cparams)) {
    for (const [k, v] of Object.entries(cparams)) {
      if (isNum(v)) useStore.getState().setCParam(k, cut(v));
    }
  }
  const keyCall = q.get("keyCall");
  if (keyCall !== null) useStore.getState().setKeyCall(keyCall || null);

  const beat = json(q.get("beat"));
  if (isRecord(beat)) {
    const bst = useStore.getState();
    if (Array.isArray(beat.steps)) bst.setBeatSteps(beat.steps as typeof bst.beat.steps, typeof beat.preset === "string" ? beat.preset : null);
    const bpm = isNum(beat.bpm) ? clamp(cut(beat.bpm), 40, 240) : null;
    const swing = isNum(beat.swing) ? clamp(cut(beat.swing), 0, 1) : null;
    if (bpm !== null || swing !== null) bst.setBeatTempo({ ...(bpm !== null ? { bpm } : {}), ...(swing !== null ? { swing } : {}) });
    bst.setBeatPlaying(false);
  }
  const mic = q.get("mic");
  if (mic !== null) useStore.getState().setMic(mic === "1");
}

/** Undo the share query, keeping the page route (`show`) and the plugin token (`k`). */
function cleanUrl(): void {
  const keep = new URLSearchParams();
  for (const key of ["show", "k"]) {
    const v = new URLSearchParams(location.search).get(key);
    if (v !== null) keep.set(key, v);
  }
  const suffix = keep.toString();
  const clean = `${location.pathname}${suffix ? `?${suffix}` : ""}${location.hash}`;
  try {
    history.replaceState(null, "", clean);
  } catch {
    // file:// or a restricted history: leaving the URL is better than failing the load
  }
}

function isNamed(q: URLSearchParams): boolean {
  return ["v", "m", "l", "b", "s", "a", "f", "u", "w", "p", "g", "c", "kc", "q", "d", "bpm", "swing", "preset", "mic"].some((k) => q.has(k));
}

/** Apply the URL's query once, before the first render, then strip it. */
export function applyQuery(): void {
  if (inPlugin) return;
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].length) return;

  if (isNamed(q)) applyNamed(q);
  else applyLegacy(q);

  const t = q.get("t");
  if (t !== null) {
    if (useStore.getState().mode === "sing") useSing.getState().setLyrics(t);
    else useSpeech.getState().edit({ text: t });
  }

  cleanUrl();
}

/** The short URL for the current tab: named parameters, comma arrays, text in `t`. */
export function shareUrl(): string {
  const s = useStore.getState();
  const sp = useSpeech.getState();
  const sg = useSing.getState();
  const src = s.source as unknown as Record<string, number | boolean>;
  const art = s.artic as unknown as Record<string, number>;
  const parts: string[] = [];
  const add = (k: string, v: string) => {
    // commas, colons and semicolons are legal in a query value; leaving them literal keeps the
    // link readable (and shorter than %2C / %3A / %3B)
    const encoded = encodeURIComponent(v).replace(/%2C/g, ",").replace(/%3A/g, ":").replace(/%3B/g, ";");
    parts.push(`${k}=${encoded}`);
  };

  add("v", "1");
  add("m", s.mode);
  add("l", sg.lang);
  add("b", `${cut(s.body.female)},${cut(s.body.child)}`);
  add("s", SOURCE_KEYS.map((k) => (typeof src[k] === "boolean" ? (src[k] ? "1" : "0") : String(cut(Number(src[k]))))).join(","));
  add("a", ARTIC_KEYS.map((k) => String(cut(Number(art[k])))).join(","));
  add("f", s.tipFree ? "1" : "0");
  add("u", String(cut(s.volume)));
  add("w", VIEW_KEYS.map((k) => (s.view[k] ? "1" : "0")).join(""));

  let text: string | null = null;
  if (s.mode === "speak") {
    add("p", [sp.ipa ? "1" : "0", sp.chinese ? "1" : "0", sp.xsampa ? "1" : "0", String(cut(sp.rate))].join(","));
    text = sp.text;
  } else if (s.mode === "sing") {
    add("g", [sg.tune, String(cut(sg.tempo)), String(Math.round(sg.key)), String(cut(sg.vibrato))].join(","));
    text = sg.lyrics;
  } else if (s.mode === "bestiary") {
    add("c", s.creature);
    if (s.keyCall !== null) add("kc", s.keyCall);
    add("q", Object.entries(s.cparams[s.creature] ?? {}).map(([k, v]) => `${k}:${cut(v)}`).join(";"));
  } else if (s.mode === "beatbox") {
    add("d", stepsParam(s.beat.steps));
    add("bpm", String(cut(s.beat.bpm)));
    add("swing", String(cut(s.beat.swing)));
    if (s.beat.preset !== null) add("preset", s.beat.preset);
    add("mic", s.mic ? "1" : "0");
  }

  if (text !== null) add("t", text);
  return `${location.origin}${location.pathname}?${parts.join("&")}`;
}
