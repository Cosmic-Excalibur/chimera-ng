import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skippedLines } from "../skipped.ts";
import { useStore } from "../store.ts";
import { useSing } from "../singing.ts";
import { speakText, stopSpeaking, currentPlan, spokenWordNow, speakingNow, useSpeech, checkTone } from "../speech.ts";
import { mouthWords } from "../mouthWords.ts";
import type { Lang } from "../../wasm/engine.ts";
import { Slider } from "./Controls.tsx";
import { Chip, Screen } from "./Screen.tsx";
import { LangPick } from "./LangPick.tsx";
import { ActionBar, PrimaryButton } from "./ActionBar.tsx";
import { ScoreView, ScoreFollowButton, planNow } from "./ScoreView.tsx";
import { TubeView } from "./TubeView.tsx";
import { Stroboscope } from "./Stroboscope.tsx";
import type { InfoFn, SlotsFn } from "./AnatomyView.tsx";
import { V } from "../colors.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { inPlugin } from "../../audio/pluginBridge.ts";
import { canRecordAudio, AudioClip } from "../../audio/recordAudio.ts";
import { ipaChineseToXsampa, xsampaChineseToIpa } from "../xsampa.ts";
import { canonicalIpa } from "../ipaAliases.ts";
import { useSettings } from "../settings.ts";

/** the segment sounding now in the current utterance */
function soundingSegment(): string | null {
  if (!speakingNow()) return null;
  const sp = currentPlan();
  const now = planNow(sp);
  if (!sp || now < 0) return null;
  return sp.plan.segments.find((s) => now >= s.t0 && now < s.t1)?.ipa ?? null;
}

/** Speak mode's readouts under the chin: the sound being made, jaw, lip shape, soft palate */
/** the word being spoken, at the mouth */
export const speechWords = mouthWords(spokenWordNow, V.white);

export const speechSlots: SlotsFn = (_m, a, f) => {
  const sound = soundingSegment();
  const lips = a.lipAp < 0.05 ? "Closed" : a.lipWidth < 0.55 ? "Round" : a.lipAp > 1.3 ? "Open" : "Spread";
  return [
    sound ? { label: "Sound", value: sound, color: V.green, ipa: true } : { label: "Sound", value: "-", color: V.green },
    { label: "Jaw", value: a.jaw.toFixed(1), unit: "cm", color: V.red },
    { label: "Lips", value: lips, color: V.pink },
    { label: "Soft palate", value: f.velumPort > 0.02 ? "Open" : "Shut", color: V.white },
  ];
};

/** what the voice is doing: voiced or not, where the noise is, the lungs */
export const speechInfo: InfoFn = (m, _f, tele) => {
  if (!tele) return [];
  const t = tele.t;
  const out = [t.voicing > 0.3 ? `Voiced ${t.f0.toFixed(0)} Hz` : "Voiceless"];
  if (t.noiseLevel > 1 && t.noiseNode >= 0) {
    const s = m.branchS(t.noiseNode, t.phLen, t.orLen);
    if (s >= 0) out.push(`Noise at ${s.toFixed(1)} cm`);
  }
  out.push(`Lungs ${t.pLung.toFixed(1)} cmH₂O`);
  return out;
};

/** Whether speech is sounding, polled each frame (re-renders only when it changes). */
function useSpeaking(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      setOn(speakingNow());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return on;
}

/** Speak mode's right column: the speak button, what to say, the gestural score, the tube and folds. */
/** In the plugin: the lines a note says, with the next one marked. */
function Lines() {
  const lines = useSpeech((s) => s.lines);
  const cursor = useSpeech((s) => s.cursor);
  const setCursor = useSpeech((s) => s.setCursor);
  return (
    <div className="syllables say-lines" role="group" aria-label="Lines. Each note says the marked one; choose another to start there.">
      {lines.map((l, i) => (
        <button key={i} className={`syl say-line${i === cursor ? " next" : ""}`} onClick={() => setCursor(i)} aria-current={i === cursor ? "step" : undefined} title={`Say from “${l}”`}>
          {l}
        </button>
      ))}
      {!lines.length && <span className="dim">No words: the notes say nothing.</span>}
      <Chip toggle={false} className="from-start" onClick={() => setCursor(0)} disabled={cursor === 0}>
        From the start
      </Chip>
    </div>
  );
}

/** Bottom-right grip of the IPA input: grows the whole s-say row by taking height from the row
 * below, never by making the right panel (or the page) taller. */
function SayResizeGrip() {
  const drag = useRef<{ id: number; y: number; rows: number[]; index: number; minA: number; minB: number; parent: HTMLElement } | null>(null);
  const parse = (s: string) => s.split(/\s+/).map(parseFloat).filter((n) => Number.isFinite(n) && n > 0);
  return (
    <span
      className="say-grip"
      role="separator"
      aria-label="Resize the IPA input"
      title="Drag to resize the input; it stops at the panel bounds"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const parent = (e.currentTarget as HTMLElement).closest<HTMLElement>(".right-speak");
        const say = parent?.querySelector<HTMLElement>(".s-say");
        if (!parent || !say) return;
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const cs = getComputedStyle(parent);
        const rows = parse(cs.gridTemplateRows);
        const gap = parseFloat(cs.rowGap) || 0;
        const parentRect = parent.getBoundingClientRect();
        const sayTop = say.getBoundingClientRect().top - parentRect.top;
        let index = -1, at = 0;
        rows.forEach((r, i) => {
          if (sayTop >= at - 2 && sayTop < at + r + gap) index = i;
          at += r + gap;
        });
        if (index < 0 || index + 1 >= rows.length) return;
        // Measure the real content floors of the two rows involved; if the input grows, only the
        // row below gives up height, and it stops at its own minimum.
        const saved = parent.style.gridTemplateRows;
        parent.style.gridTemplateRows = rows.map(() => "min-content").join(" ");
        const measured = parse(getComputedStyle(parent).gridTemplateRows);
        parent.style.gridTemplateRows = saved;
        drag.current = {
          id: e.pointerId,
          y: e.clientY,
          rows,
          index,
          minA: Math.min(rows[index], measured[index] ?? 0),
          minB: Math.min(rows[index + 1], measured[index + 1] ?? 0),
          parent,
        };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d || d.id !== e.pointerId) return;
        const dy = e.clientY - d.y;
        const lo = Math.min(0, d.minA - d.rows[d.index]);
        const hi = Math.max(0, d.rows[d.index + 1] - d.minB);
        const delta = Math.max(lo, Math.min(hi, dy));
        const next = d.rows.slice();
        next[d.index] += delta;
        next[d.index + 1] -= delta;
        const total = next.reduce((a, b) => a + b, 0);
        d.parent.style.gridTemplateRows = next.map((n) => `minmax(0, ${(n / total) * 1000}fr)`).join(" ");
        // the grid grips live in .right-speak; keep them aligned with the row change
        window.dispatchEvent(new Event("resize"));
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onLostPointerCapture={() => (drag.current = null)}
    >
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        <path d="M15 5 5 15M15 9 9 15M15 13 13 15" fill="none" stroke="currentColor" strokeWidth="1" />
      </svg>
    </span>
  );
}

export function SpeakRight() {
  const body = useStore((s) => s.body);
  const f0 = useStore((s) => s.source.f0);
  const start = useStore((s) => s.start);
  // one language for Speak and Sing, kept with Sing's words
  const lang = useSing((s) => s.lang);
  const setLang = useSing((s) => s.setLang);
  // kept in a store, so the plugin saves them with the project and reads them on the audio thread
  const { text, ipa, chinese, xsampa, rate, rateMin, rateMax, hanzi, edit } = useSpeech();
  const hanziReference = useSettings((s) => s.hanziReference);
  const setText = (v: string) => edit({ text: v });
  const setIpa = (v: boolean) => {
    if (v) edit({ ipa: true, chinese: false, xsampa: false, ...(xsampa ? { text: xsampaChineseToIpa(text) } : {}) });
    else edit({ ipa: false, chinese: false, xsampa: false });
  };
  const setXsampa = (v: boolean) => {
    if (v) edit({ xsampa: true, chinese: true, ipa: false, text: ipaChineseToXsampa(text) });
    else edit({ xsampa: false, chinese: true, ipa: false, text: xsampaChineseToIpa(text) });
  };
  const setChinese = (v: boolean) => {
    if (v) edit({ chinese: true, ipa: false });
    else if (xsampa) edit({ chinese: false, xsampa: false, ipa: true, text: xsampaChineseToIpa(text) });
    else edit({ chinese: false, xsampa: false });
  };
  const setRate = (v: number) => edit({ rate: v });
  const [busy, setBusy] = useState(false);
  // The transcription line is hidden for now; it is for a future Hanzi-input mode.
  // const [trans, setTrans] = useState(currentPlan()?.transcription ?? "");
  const speaking = useSpeaking();
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ file: File; url: string } | null>(null);
  const recorder = useRef<AudioClip | null>(null);
  /** the speech has actually started since the clip was opened: now its end may close the clip */
  const armed = useRef(false);
  // useEffect(() => onPlan((p) => setTrans(p?.transcription ?? "")), []);
  const ipaText = useMemo(() => (xsampa ? xsampaChineseToIpa(text) : text), [xsampa, text]);
  // historical/dialect letters are accepted but planned as their closest supported IPA
  const engineText = useMemo(() => canonicalIpa(ipaText), [ipaText]);
  // in IPA mode: the symbols in the box that the voice will not say, updated as the text changes
  const skipped = useMemo(() => (ipa || xsampa ? skippedLines(engineText) : []), [ipa, xsampa, engineText]);
  // in the Chinese mode: tone/group/IPA warnings and the effective local values, as the text changes
  const tone = useMemo(() => (chinese ? checkTone(engineText, { body, f0, rate }) : null), [chinese, engineText, body, f0, rate]);
  // const shownTrans = chinese && tone ? tone.transcription : trans;

  const finishClip = useCallback(async () => {
    const c = recorder.current;
    if (!c) return;
    recorder.current = null;
    setRecording(false);
    try {
      const file = await c.stop("chimera-speak");
      setClip({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      console.warn("Record audio:", e);
    }
  }, []);
  // the clip's life is the speech's: it is armed when the voice starts, saved when it ends
  useEffect(() => {
    if (speaking) armed.current = true;
    else if (armed.current && recorder.current) {
      armed.current = false;
      void finishClip();
    }
  }, [speaking, finishClip]);
  useEffect(() => () => { recorder.current?.cancel(); recorder.current = null; }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);

  const speak = async (record = false) => {
    // the plugin says the next line, as a note would
    if (inPlugin) return engine.pluginSpeak();
    setBusy(true);
    try {
      await start();
      // the audio didn't start (the error shows on the bar): speaking would only light Stop
      if (!useStore.getState().started) return;
      if (record && canRecordAudio()) {
        const audio = engine.recordStream();
        if (audio) {
          recorder.current = new AudioClip(audio);
          armed.current = false;
          setRecording(true);
          setClip(null);
        }
      }
      const made = await speakText(engineText, { ipa: xsampa ? false : ipa, chinese, lang, body, rate, f0 });
      if (!made && recorder.current) {
        recorder.current.cancel();
        recorder.current = null;
        setRecording(false);
      }
    } catch (e) {
      recorder.current?.cancel();
      recorder.current = null;
      setRecording(false);
      throw e;
    } finally {
      setBusy(false);
    }
  };

  const press = () => {
    // the main button is disabled while the audio starts or the last request is busy
    if (busy || useStore.getState().starting) return;
    if (speaking) stopSpeaking();
    else void speak();
  };
  const pickLang = (l: Lang) => {
    if (l === lang && !ipa && !chinese) return;
    setLang(l);
    if (xsampa) edit({ ipa: true, chinese: false, xsampa: false, text: xsampaChineseToIpa(text) });
    else edit({ ipa: false, chinese: false, xsampa: false });
  };

  return (
    <div className="right right-speak">
      <ActionBar label="Speak" onSpace={press}>
        <PrimaryButton label="Speak" playing={speaking} busy={busy ? "Preparing…" : null} onClick={press} />
        <div className="act-slider">
          <Slider label="Rate" value={rate} min={rateMin} max={rateMax} onChange={setRate} format={(v) => `${v.toFixed(2)}×`} />
        </div>
        {/* the plugin reads Latin script as English (other scripts by their own front ends) */}
        {!inPlugin && <LangPick value={lang} onChange={pickLang} off={ipa || chinese} />}
        <Chip on={ipa && !xsampa} onClick={() => setIpa(!(ipa && !xsampa))}>
          Text is IPA
        </Chip>
        {!inPlugin && (
          <div className="act-secondary">
          {!inPlugin && (
            <label className="act-check" title="Use X-SAMPA for the Chinese IPA; tone values are written _ + digits">
              <input type="checkbox" checked={xsampa} onChange={(e) => setXsampa(e.target.checked)} />
              <span>X-SAMPA</span>
            </label>
          )}
          {!inPlugin && (
            <Chip on={chinese} onClick={() => setChinese(!chinese)}>
              汉语
            </Chip>
          )}
          {!inPlugin && canRecordAudio() && !speaking && !busy && !recording && (
            <Chip toggle={false} className="act-record" onClick={() => void speak(true)} title="Speak it and record the audio">
              Record
            </Chip>
          )}
          {!inPlugin && recording && (
            <Chip toggle={false} tone="amber" className="act-record" onClick={() => stopSpeaking()} title="Stop recording and keep the clip">
              Recording…
            </Chip>
          )}
          {clip && typeof navigator.canShare === "function" && navigator.canShare({ files: [clip.file] }) && (
            <Chip toggle={false} tone="amber" onClick={() => void navigator.share({ files: [clip.file] }).catch(() => {})}>
              Share
            </Chip>
          )}
          {clip && (
            <a className="chip" href={clip.url} download={clip.file.name}>
              Save
            </a>
          )}
          </div>
        )}
      </ActionBar>
      <Screen className="s-say" label="What to say">
        <div className={`say${inPlugin ? " say-lined" : ""}`}>
          <div className="say-row">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                // Enter is the Speak button: start, or stop the voice that is playing.
                // Shift+Enter stays available for a newline (the plugin's one-line-per-note box).
                if (e.shiftKey) return;
                e.preventDefault();
                press();
              }}
              rows={3}
              className={xsampa ? "xsampa" : undefined}
              spellCheck={!ipa && !chinese && !xsampa}
              lang={ipa || chinese || xsampa ? undefined : lang}
              aria-label={xsampa ? "X-SAMPA Chinese tone IPA to speak" : chinese ? "Chinese tone IPA to speak" : ipa ? "IPA to speak" : "Text to speak"}
              placeholder={xsampa ? "Type Chinese X-SAMPA with tone values, for example ni_25 xAu_^_2112" : chinese ? "Type IPA with tone values, for example ni25 xɑu̯2112" : ipa ? "Type IPA, for example ˈhɛloʊ" : inPlugin ? "One line per note" : "Type something for the voice to say"}
            />
            <SayResizeGrip />
          </div>
          {hanziReference && chinese && (
            <div className="say-row say-hanzi">
              <input
                type="text"
                value={hanzi}
                onChange={(e) => edit({ hanzi: e.target.value })}
                placeholder="汉字参照（可选），例如：你好"
                aria-label="Chinese reference characters"
              />
            </div>
          )}
          <div className="say-row">
            <div className="say-read">
              {/* Hidden for now; reserved for the future Hanzi-input transcription.
              <p className="transcription" aria-live="polite">
                {shownTrans ? `/${shownTrans}/` : ""}
              </p>
              */}
              <div className="say-skipped" aria-live="polite">
                {chinese && tone
                  ? tone.warnings.map((w, i) => (
                      <p key={`${w.kind}:${i}`}>
                        <span className="say-skipped-sym">{w.kind}</span> {w.message}
                      </p>
                    ))
                  : skipped.map((l) => (
                      <p key={l.what}>
                        {l.what}: <span className="say-skipped-sym">{l.symbols.join(" ")}</span>
                      </p>
                    ))}
              </div>
            </div>
          </div>
          {inPlugin && <Lines />}
        </div>
      </Screen>
      <Screen className="s-score" title="Gestural score" tools={<ScoreFollowButton />}>
        <ScoreView />
      </Screen>
      <Screen watch className="s-tube" title="Tube" sub="Glottis to lips">
        <TubeView />
      </Screen>
      <Screen watch className="s-folds" title="Vocal folds" sub="Slowed 100×">
        <Stroboscope />
      </Screen>
    </div>
  );
}
