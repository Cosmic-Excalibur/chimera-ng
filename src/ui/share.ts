/**
 * Shareable state: a URL carries the current tab's content, and opening it puts that content
 * back. Every field is optional; a field that is absent is left at its normal default (or the
 * user's saved setting). The link is produced by the round link button in the top bar.
 */
import { inPlugin } from "../audio/pluginBridge.ts";
import { TUNES } from "../song/tunes.ts";
import type { Lang } from "../wasm/engine.ts";
import { useSing } from "./singing.ts";
import { useSpeech } from "./speech.ts";
import { useStore, type Mode } from "./store.ts";

const MODES: readonly Mode[] = ["play", "speak", "sing", "bestiary", "beatbox"];
const LANGS: readonly Lang[] = ["en", "tr", "fi"];

const isMode = (v: string | null): v is Mode => v !== null && (MODES as readonly string[]).includes(v);
const isLang = (v: string | null): v is Lang => v !== null && (LANGS as readonly string[]).includes(v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

function json(s: string | null): unknown {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function num(s: string | null): number | null {
  if (s === null || s.trim() === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Apply the URL's query once, before the first render. */
export function applyQuery(): void {
  if (inPlugin) return;
  const q = new URLSearchParams(location.search);
  if (![...q.keys()].length) return;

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
      if (typeof v === "number" && Number.isFinite(v)) useStore.getState().setCParam(k, v);
    }
  }
  const keyCall = q.get("keyCall");
  if (keyCall !== null) useStore.getState().setKeyCall(keyCall || null);

  const beat = json(q.get("beat"));
  if (isRecord(beat)) {
    const bst = useStore.getState();
    if (Array.isArray(beat.steps)) bst.setBeatSteps(beat.steps as typeof bst.beat.steps, typeof beat.preset === "string" ? beat.preset : null);
    const bpm = typeof beat.bpm === "number" ? beat.bpm : null;
    const swing = typeof beat.swing === "number" ? beat.swing : null;
    if (bpm !== null || swing !== null) bst.setBeatTempo({ ...(bpm !== null ? { bpm: clamp(bpm, 40, 240) } : {}), ...(swing !== null ? { swing: clamp(swing, 0, 1) } : {}) });
    bst.setBeatPlaying(false);
  }
  const mic = q.get("mic");
  if (mic !== null) useStore.getState().setMic(mic === "1");
}

/** The URL for the current tab, with every current value that tab uses. */
export function shareUrl(): string {
  const s = useStore.getState();
  const sp = useSpeech.getState();
  const sg = useSing.getState();
  const q = new URLSearchParams();
  q.set("mode", s.mode);
  q.set("body", JSON.stringify(s.body));
  q.set("source", JSON.stringify(s.source));
  q.set("artic", JSON.stringify(s.artic));
  q.set("tipFree", s.tipFree ? "1" : "0");
  q.set("volume", String(s.volume));
  q.set("view", JSON.stringify(s.view));
  q.set("lang", sg.lang);
  if (s.mode === "speak") {
    q.set("text", sp.text);
    q.set("ipa", sp.ipa ? "1" : "0");
    q.set("chinese", sp.chinese ? "1" : "0");
    q.set("xsampa", sp.xsampa ? "1" : "0");
    q.set("rate", String(sp.rate));
  } else if (s.mode === "sing") {
    q.set("lyrics", sg.lyrics);
    q.set("tune", sg.tune);
    q.set("tempo", String(sg.tempo));
    q.set("key", String(sg.key));
    q.set("vibrato", String(sg.vibrato));
  } else if (s.mode === "bestiary") {
    q.set("creature", s.creature);
    q.set("cparams", JSON.stringify(s.cparams[s.creature] ?? {}));
    if (s.keyCall !== null) q.set("keyCall", s.keyCall);
  } else if (s.mode === "beatbox") {
    q.set("beat", JSON.stringify({ steps: s.beat.steps, bpm: s.beat.bpm, swing: s.beat.swing, preset: s.beat.preset }));
    q.set("mic", s.mic ? "1" : "0");
  }
  return `${location.origin}${location.pathname}?${q.toString()}`;
}
