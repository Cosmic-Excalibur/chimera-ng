/**
 * Shareable state: a URL carries the current tab's content, and opening it puts that content
 * back. Every field is optional; a field that is absent is left at its normal default (or the
 * user's saved setting). The link is produced by the round link button in the top bar.
 *
 * Links are packed into one `s` parameter (base64url JSON with short keys and positional
 * arrays) so they stay short; the spoken/sung text is the separate `t` parameter. Numeric values
 * are cut, not rounded, at three decimals. After parsing, the share parameters are removed with
 * `history.replaceState`, so a refresh does not overwrite whatever the user changed since.
 */
import { inPlugin } from "../audio/pluginBridge.ts";
import { TUNES } from "../song/tunes.ts";
import type { BeatStep, BodyMix, HumanArtic, Lang, VoiceSource } from "../wasm/engine.ts";
import { useSing } from "./singing.ts";
import { useSpeech } from "./speech.ts";
import { useStore, type Mode, type ViewOptions } from "./store.ts";

const MODES: readonly Mode[] = ["play", "speak", "sing", "bestiary", "beatbox"];
const LANGS: readonly Lang[] = ["en", "tr", "fi"];

const isMode = (v: string | null): v is Mode => v !== null && (MODES as readonly string[]).includes(v);
const isLang = (v: string | null): v is Lang => v !== null && (LANGS as readonly string[]).includes(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** URL numbers keep three decimals and are cut toward zero, not rounded. */
const DECIMALS = 3;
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

/* positional keys: short URLs, stable order */

const SOURCE_KEYS = ["f0", "glide", "pressure", "breathiness", "tension", "fry", "roughness", "vibratoDepth", "vibratoRate", "drift", "voiced", "brightness"] as const;
const ARTIC_KEYS = ["jaw", "tbX", "tbY", "ttX", "ttY", "ttCurl", "root", "lipAp", "lipProt", "lipWidth", "labiodental", "velum", "larynx", "epilarynx", "ventricular", "lateral", "dorsum"] as const;
const VIEW_KEYS = ["pressure", "particles", "grid", "calipers", "threeD"] as const;

interface Packed {
  v: number;
  m: Mode;
  l: Lang;
  b: [number, number];
  s: number[];
  a: number[];
  f: 0 | 1;
  u: number;
  w: number[];
  /** Speak: ipa, chinese, xsampa, rate */
  p?: number[];
  /** Sing: tune, tempo, key, vibrato */
  g?: [string, number, number, number];
  /** Bestiary: creature, key call, calibrated parameters */
  c?: string;
  k?: string;
  q?: Record<string, number>;
  /** Beatbox: steps, bpm, swing, preset, mic */
  d?: [unknown[], number, number, string | null, number];
}

/* base64url of UTF-8 JSON: a URL-safe single parameter */

function b64urlEncode(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function b64urlDecode(text: string): string {
  const b = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b + "=".repeat((4 - (b.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

function pack(p: Packed): string {
  return b64urlEncode(JSON.stringify(p));
}

function unpack(s: string): Packed | null {
  try {
    const v = JSON.parse(b64urlDecode(s));
    return isRecord(v) ? (v as unknown as Packed) : null;
  } catch {
    return null;
  }
}

function packSteps(steps: (BeatStep | null)[]): unknown[] {
  return steps.map((s) => {
    if (s === null) return null;
    const row: [string, number?, number?] = [s.id];
    if (s.note !== undefined) row.push(cut(s.note));
    if (s.accent !== undefined) row.push(cut(s.accent));
    return row;
  });
}

function unpackSteps(v: unknown): (BeatStep | null)[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => {
    if (x === null) return null;
    if (!Array.isArray(x) || typeof x[0] !== "string") return null;
    const step: BeatStep = { id: x[0] };
    if (isNum(x[1])) step.note = cut(x[1]);
    if (isNum(x[2])) step.accent = cut(x[2]);
    return step;
  });
}

/** Apply the packed form. */
function applyPacked(p: Packed): void {
  const st = useStore.getState();
  if (isMode(p.m)) st.setMode(p.m);
  if (isLang(p.l)) useSing.getState().setLang(p.l);

  if (Array.isArray(p.b) && p.b.length >= 2 && isNum(p.b[0]) && isNum(p.b[1])) {
    st.setBody({ female: clamp(cut(p.b[0]), 0, 1), child: clamp(cut(p.b[1]), 0, 1) } as BodyMix);
  }
  if (Array.isArray(p.s) && p.s.length === SOURCE_KEYS.length) {
    const source: Partial<VoiceSource> = {};
    SOURCE_KEYS.forEach((k, i) => {
      const v = p.s[i];
      if (k === "voiced") source.voiced = v !== 0;
      else if (isNum(v)) source[k] = cut(v);
    });
    st.setSource(source);
  }
  if (Array.isArray(p.a) && p.a.length === ARTIC_KEYS.length) {
    const artic: Partial<HumanArtic> = {};
    ARTIC_KEYS.forEach((k, i) => {
      if (isNum(p.a[i])) artic[k] = cut(p.a[i]);
    });
    st.setArtic(artic, p.f === 1 ? true : p.f === 0 ? false : undefined);
  }
  if (isNum(p.u)) st.setVolume(clamp(cut(p.u), 0, 1));
  if (Array.isArray(p.w)) {
    const view: Partial<ViewOptions> = {};
    VIEW_KEYS.forEach((k, i) => {
      if (isNum(p.w[i])) view[k] = p.w[i] !== 0;
    });
    st.setView(view);
  }

  if (Array.isArray(p.p) && p.p.length >= 4) {
    const [ipa, chinese, xsampa, rate] = p.p;
    useSpeech.getState().edit({
      ipa: xsampa !== 0 && chinese === 0 && ipa !== 0,
      chinese: xsampa !== 0 || chinese !== 0,
      xsampa: xsampa !== 0,
      ...(isNum(rate) ? { rate: clamp(cut(rate), 0.5, 1.8) } : {}),
    });
  }

  if (Array.isArray(p.g) && p.g.length >= 4) {
    const [tune, tempo, key, vibrato] = p.g;
    useSing.setState({
      ...(typeof tune === "string" && TUNES.some((t) => t.id === tune) ? { tune } : {}),
      ...(isNum(tempo) ? { tempo: clamp(cut(tempo), 0.5, 1.5) } : {}),
      ...(isNum(key) ? { key: clamp(Math.round(key), -12, 12) } : {}),
      ...(isNum(vibrato) ? { vibrato: clamp(cut(vibrato), 0, 100) } : {}),
    });
  }

  if (typeof p.c === "string") st.setCreature(p.c);
  if (isRecord(p.q)) {
    for (const [k, v] of Object.entries(p.q)) if (isNum(v)) st.setCParam(k, cut(v));
  }
  if (typeof p.k === "string") st.setKeyCall(p.k || null);

  if (Array.isArray(p.d) && p.d.length >= 2) {
    const bst = useStore.getState();
    const steps = unpackSteps(p.d[0]);
    if (steps.length) bst.setBeatSteps(steps, typeof p.d[3] === "string" ? p.d[3] : null);
    const bpm = isNum(p.d[1]) ? clamp(cut(p.d[1]), 40, 240) : null;
    const swing = isNum(p.d[2]) ? clamp(cut(p.d[2]), 0, 1) : null;
    if (bpm !== null || swing !== null) bst.setBeatTempo({ ...(bpm !== null ? { bpm } : {}), ...(swing !== null ? { swing } : {}) });
    if (p.d[4] === 0 || p.d[4] === 1) bst.setMic(p.d[4] === 1);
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

/** Apply the URL's query once, before the first render, then strip it. */
export function applyQuery(): void {
  if (inPlugin) return;
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].length) return;

  const packed = q.get("s");
  const p = packed ? unpack(packed) : null;
  if (p) applyPacked(p);
  else applyLegacy(q);

  const t = q.get("t");
  if (t !== null) {
    if (useStore.getState().mode === "sing") useSing.getState().setLyrics(t);
    else useSpeech.getState().edit({ text: t });
  }

  cleanUrl();
}

/** The short URL for the current tab. Common state is one packed `s`; text is `t`. */
export function shareUrl(): string {
  const s = useStore.getState();
  const sp = useSpeech.getState();
  const sg = useSing.getState();
  const src = s.source as unknown as Record<string, number | boolean>;
  const art = s.artic as unknown as Record<string, number>;

  const packed: Packed = {
    v: 1,
    m: s.mode,
    l: sg.lang,
    b: [cut(s.body.female), cut(s.body.child)],
    s: SOURCE_KEYS.map((k) => (typeof src[k] === "boolean" ? (src[k] ? 1 : 0) : cut(Number(src[k])))),
    a: ARTIC_KEYS.map((k) => cut(Number(art[k]))),
    f: s.tipFree ? 1 : 0,
    u: cut(s.volume),
    w: VIEW_KEYS.map((k) => (s.view[k] ? 1 : 0)),
  };

  let text: string | null = null;
  if (s.mode === "speak") {
    packed.p = [sp.ipa ? 1 : 0, sp.chinese ? 1 : 0, sp.xsampa ? 1 : 0, cut(sp.rate)];
    text = sp.text;
  } else if (s.mode === "sing") {
    packed.g = [sg.tune, cut(sg.tempo), Math.round(sg.key), cut(sg.vibrato)];
    text = sg.lyrics;
  } else if (s.mode === "bestiary") {
    packed.c = s.creature;
    if (s.keyCall !== null) packed.k = s.keyCall;
    packed.q = Object.fromEntries(Object.entries(s.cparams[s.creature] ?? {}).map(([k, v]) => [k, cut(v)]));
  } else if (s.mode === "beatbox") {
    packed.d = [packSteps(s.beat.steps), cut(s.beat.bpm), cut(s.beat.swing), s.beat.preset, s.mic ? 1 : 0];
  }

  const q = new URLSearchParams();
  q.set("s", pack(packed));
  if (text !== null) q.set("t", text);
  return `${location.origin}${location.pathname}?${q.toString()}`;
}
