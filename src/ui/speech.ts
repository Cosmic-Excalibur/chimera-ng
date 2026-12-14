/**
 * Main-thread speech planning: text/IPA → phrases → gestural plan → worklet. In the plugin Rust plans
 * and plays, and this follows what it says (docs/plugin.md, "Speak").
 */
import { create } from "zustand";
import { inPlugin } from "../audio/pluginBridge.ts";
import type { BodyMix } from "../wasm/types.ts";
import { EnglishG2P, MandarinLexicon, finnishPhrases, turkishPhrases, type Lang, type Phrase } from "../wasm/engine.ts";
import { planPhrases, planToneSpeech, toneIpaCheck, tokenizeIpa, type ToneSyllableOut, type ToneWarning } from "../wasm/engine.ts";
import { type Plan, type Segment } from "../wasm/engine.ts";
import { engine } from "../audio/AudioEngine.ts";
import type { Gesture } from "../wasm/types.ts";
import { ipaPhraseTexts } from "./skipped.ts";
import { wordSpans, type WordSpan } from "./words.ts";

export const g2p = new EnglishG2P();
/** the Mandarin front end's lexicon, loaded when lyrics first have Han characters */
export const zh = new MandarinLexicon();

interface SpeechState {
  text: string;
  /** the text is IPA */
  ipa: boolean;
  /** the text is Chinese tone-IPA (tone values, groups, equal syllable slots) */
  chinese: boolean;
  /** the text is X-SAMPA; converted to IPA before planning, shown in a code font */
  xsampa: boolean;
  rate: number;
  /** in the plugin: the lines a note says, and the next one */
  lines: string[];
  cursor: number;
  edit: (e: { text?: string; ipa?: boolean; chinese?: boolean; xsampa?: boolean; rate?: number }) => void;
  setCursor: (i: number) => void;
}

const SPEECH_KEY = "chimera-ng-speech";

/** The first visit opens on the Chinese tone example; the plugin's box is its project's. */
function defaultSpeech(): { text: string; ipa: boolean; chinese: boolean; xsampa: boolean; rate: number } {
  return inPlugin
    ? { text: "Hello. Can you hear me?", ipa: false, chinese: false, xsampa: false, rate: 1 }
    : { text: "ni25 xɑu̯2112", ipa: false, chinese: true, xsampa: false, rate: 1 };
}

/** The old default is replaced once so a browser that never edited it sees the new example. */
function migratedText(text: string): string {
  if (text === "ni25 hɑu212") return "ni25 xɑu̯2112";
  if (text === "ni_25 hAu_212") return "ni_25 xAu_^_2112";
  return text;
}

/** The last text/mode/rate this browser said (Sing keeps its own the same way). */
function keptSpeech(): { text: string; ipa: boolean; chinese: boolean; xsampa: boolean; rate: number } {
  const d = defaultSpeech();
  if (inPlugin) return d;
  try {
    const k = JSON.parse(localStorage.getItem(SPEECH_KEY) ?? "null") as Partial<typeof d> | null;
    if (!k) return d;
    const xsampa = typeof k.xsampa === "boolean" ? k.xsampa : d.xsampa;
    const chinese = xsampa ? true : typeof k.chinese === "boolean" ? k.chinese : d.chinese;
    return {
      text: migratedText(typeof k.text === "string" ? k.text : d.text),
      ipa: xsampa ? false : chinese ? false : typeof k.ipa === "boolean" ? k.ipa : d.ipa,
      chinese,
      xsampa,
      rate: typeof k.rate === "number" && k.rate >= 0.5 && k.rate <= 1.8 ? k.rate : d.rate,
    };
  } catch {
    return d; // no storage here (a private window): start fresh
  }
}

const atLoad = keptSpeech();

export const useSpeech = create<SpeechState>((set) => ({
  text: atLoad.text,
  ipa: atLoad.ipa,
  chinese: atLoad.chinese,
  xsampa: atLoad.xsampa,
  rate: atLoad.rate,
  lines: [],
  cursor: 0,
  edit: (e) => {
    set((s) => ({ ...s, ...e, ...(e.xsampa ? { chinese: true, ipa: false } : {}) }));
    // v1: the plugin's Speak is English/IPA only; do not send the web-only mode to it
    if (inPlugin) engine.pluginSpeech({ text: e.text, ipa: e.ipa, rate: e.rate });
  },
  setCursor: (i) => {
    set({ cursor: i });
    engine.pluginSpeechCursor(i);
  },
}));

useSpeech.subscribe((s, p) => {
  if (inPlugin) return;
  if (s.text === p.text && s.ipa === p.ipa && s.chinese === p.chinese && s.xsampa === p.xsampa && s.rate === p.rate) return;
  try {
    localStorage.setItem(SPEECH_KEY, JSON.stringify({ text: s.text, ipa: s.ipa, chinese: s.chinese, xsampa: s.xsampa, rate: s.rate }));
  } catch {
    // not kept: the session still works
  }
});

export interface SpokenPlan {
  plan: Plan;
  /** worklet-clock offset of the plan's time 0 (set when the worklet confirms) */
  offset: number | null;
  id: number;
  transcription: string;
  /** each word's span in the plan */
  words: WordSpan[];
  /** in the Chinese tone-IPA mode: the effective syllable spans and local tone values */
  syllables?: ToneSyllableOut[];
  warnings?: ToneWarning[];
}

let current: SpokenPlan | null = null;
/** the plan a stop cut short: its words are no longer being said */
let cutId = -1;
const listeners = new Set<(p: SpokenPlan | null) => void>();
engine.onPlanned((m) => {
  if (current && m.id === current.id) {
    current = { ...current, offset: m.t0 };
    for (const l of listeners) l(current);
  }
});

export function onPlan(l: (p: SpokenPlan | null) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function currentPlan(): SpokenPlan | null {
  return current;
}

export function ipaToPhrases(text: string): Phrase[] {
  return ipaPhraseTexts(text).map((p) => ({ segments: tokenizeIpa(p), intonation: "statement" as const, pause: 0.3, words: [] }));
}

export function transcribe(phrases: { segments: Segment[]; intonation?: string }[]): string {
  return phrases.map((p) => p.segments.map((s) => (s.stress === 1 ? "ˈ" : s.stress === 2 ? "ˌ" : "") + s.ipa + (s.wordEnd ? " " : "")).join("").trim() + (p.intonation === "question" ? "?" : "")).join(" | ");
}

export function speakPhrases(phrases: { segments: Segment[]; intonation?: "statement" | "question" | "flat"; pause?: number; words?: string[] }[], o: { body: BodyMix; rate: number; f0: number; englishSpeech?: boolean }): SpokenPlan {
  const plan = planPhrases(phrases, { ...o, t0: 0 });
  const id = engine.schedule({ gestures: plan.gestures.map((g: Gesture) => ({ ...g, targets: { ...g.targets } })), segments: plan.segments, end: plan.end });
  current = { plan, offset: null, id, transcription: transcribe(phrases), words: wordSpans(phrases, plan) };
  for (const l of listeners) l(current);
  return current;
}

/** The Speak box's live notice for the Chinese mode (parse + effective values; no scheduling). */
export function checkTone(text: string, o: { body: BodyMix; rate: number; f0: number }) {
  return toneIpaCheck(text, { body: o.body, t0: 0, f0: o.f0, rate: o.rate });
}

/** Say Chinese tone-IPA: IPA syllables with five-level tones, groups and equal slots. */
export function speakTone(text: string, o: { body: BodyMix; rate: number; f0: number }): SpokenPlan | null {
  if (!text.trim()) return null;
  const made = planToneSpeech(text, { body: o.body, t0: 0, f0: o.f0, rate: o.rate });
  if (!made.plan.segments.length) return null;
  const id = engine.schedule({ gestures: made.plan.gestures.map((g: Gesture) => ({ ...g, targets: { ...g.targets } })), segments: made.plan.segments, end: made.plan.end });
  current = {
    plan: made.plan,
    offset: null,
    id,
    transcription: made.transcription,
    words: made.syllables.map((s) => ({ text: s.text, t0: s.t0, t1: s.t1 })),
    syllables: made.syllables,
    warnings: made.warnings,
  };
  for (const l of listeners) l(current);
  return current;
}

/** Say text: IPA, Chinese tone-IPA, or words read as `lang` (English unless said). */
export async function speakText(text: string, o: { ipa: boolean; chinese?: boolean; lang?: Lang; body: BodyMix; rate: number; f0: number }): Promise<SpokenPlan | null> {
  if (!text.trim()) return null;
  if (o.chinese) return speakTone(text, o);
  let phrases: Phrase[];
  if (o.ipa) phrases = ipaToPhrases(text);
  else if (o.lang === "tr") phrases = turkishPhrases(text);
  else if (o.lang === "fi") phrases = finnishPhrases(text);
  else {
    try {
      await g2p.load();
    } catch {
      // dictionary unavailable: the letter-to-sound rules still work
    }
    phrases = g2p.toPhrases(text);
  }
  if (!phrases.length) return null;
  return speakPhrases(phrases, { ...o, englishSpeech: o.ipa || (o.lang ?? "en") === "en" });
}

export function stopSpeaking(): void {
  engine.stopSpeech();
  if (current) cutId = current.id;
}

/** Whether an utterance is sounding: scheduled (or waiting for the worklet) and not over or stopped. */
export function speakingNow(): boolean {
  const p = current;
  if (!p || p.id === cutId) return false;
  const t = engine.voiceClock();
  if (p.offset === null || t === null) return true;
  return t - p.offset < p.plan.end;
}

/** The word being spoken now (null between words and once the speech is over or stopped). */
export function spokenWordNow(): { key: string; text: string } | null {
  const p = current;
  const t = engine.voiceClock();
  if (!p || p.offset === null || t === null || p.id === cutId) return null;
  const pt = t - p.offset;
  const i = p.words.findIndex((w) => pt >= w.t0 && pt < w.t1 + 0.05);
  return i < 0 ? null : { key: `${p.id}:${i}`, text: p.words[i].text };
}

// ---- in the plugin: what Rust is saying

/** `spokenLine` values: bridge's NOT_SPEAKING and SAYING_PAD. */
const NOT_SPEAKING = -1, SAYING_PAD = -2;
let spokenSerial = -1;

/** Rust's spoken serial changed: fetch that plan, unless it has been replaced since it started. */
export async function followSpoken(serial: number, line: number, generation: number, t0: number): Promise<void> {
  if (serial === spokenSerial) return;
  spokenSerial = serial;
  // what was sounding has stopped, whether or not the reply below is usable
  if (current) cutId = current.id;
  if (line === NOT_SPEAKING) return;
  const r = await fetch(line === SAYING_PAD ? "/speech/pad" : `/speech/${line}`, { cache: "no-store" });
  if (!r.ok) return;
  const got = (await r.json()) as { generation: number; phrases: Phrase[]; plan: Plan };
  // a plan from another generation isn't what's sounding, and another line may have started by now
  if (got.generation !== generation || serial !== spokenSerial) return;
  current = { plan: got.plan, offset: t0, id: serial, transcription: transcribe(got.phrases), words: wordSpans(got.phrases, got.plan) };
  for (const l of listeners) l(current);
}
