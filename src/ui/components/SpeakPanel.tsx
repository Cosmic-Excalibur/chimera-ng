import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { skippedLines } from "../skipped.ts";
import { useStore } from "../store.ts";
import { useSing } from "../singing.ts";
import { speakText, speakPhrases, stopSpeaking, onPlan, currentPlan, spokenWordNow, speakingNow, useSpeech, checkTone } from "../speech.ts";
import { mouthWords } from "../mouthWords.ts";
import { tokenizeIpa, type Lang } from "../../wasm/engine.ts";
import { Slider } from "./Controls.tsx";
import { Chip, Screen } from "./Screen.tsx";
import { LangPick } from "./LangPick.tsx";
import { ActionBar, PrimaryButton } from "./ActionBar.tsx";
import { ScoreView, planNow } from "./ScoreView.tsx";
import { TubeView } from "./TubeView.tsx";
import { Stroboscope } from "./Stroboscope.tsx";
import type { InfoFn, SlotsFn } from "./AnatomyView.tsx";
import { V } from "../colors.ts";
import { engine } from "../../audio/AudioEngine.ts";
import { inPlugin } from "../../audio/pluginBridge.ts";
import { canRecordAudio, AudioClip } from "../../audio/recordAudio.ts";
import { ipaChineseToXsampa, xsampaChineseToIpa } from "../xsampa.ts";
import { canonicalIpa } from "../ipaAliases.ts";

// IPA pulmonic consonant chart (rows = manner, columns = place); empty cells are null
const PLACES = ["Bilabial", "Labiodental", "Dental", "Alveolar", "Postalveolar", "Retroflex", "Palatal", "Velar", "Uvular", "Pharyngeal", "Glottal"];
/** short headings for the chart's narrow columns (the full names are the cells' titles) */
const PLACE_SHORT = ["Bilab", "Labdent", "Dental", "Alveol", "Postalv", "Retrofl", "Palatal", "Velar", "Uvular", "Pharyn", "Glottal"];
const MANNER_SHORT: Record<string, string> = { "Lateral fricative": "Lat fric", Approximant: "Approx" };
const CHART: [string, (string | null)[][]][] = [
  ["Plosive", [["p", "b"], [null, null], [null, null], ["t", "d"], [null, null], ["ʈ", "ɖ"], ["c", "ɟ"], ["k", "g"], ["q", "ɢ"], [null, null], ["ʔ", null]]],
  ["Nasal", [[null, "m"], [null, "ɱ"], [null, null], [null, "n"], [null, null], [null, "ɳ"], [null, "ɲ", "ȵ"], [null, "ŋ"], [null, "ɴ"], [null, null], [null, null]]],
  ["Trill", [[null, "ʙ"], [null, null], [null, null], [null, "r"], [null, null], [null, null], [null, null], [null, null], [null, "ʀ"], [null, null], [null, null]]],
  ["Tap", [[null, null], [null, null], [null, null], [null, "ɾ"], [null, null], [null, "ɽ"], [null, null], [null, null], [null, null], [null, null], [null, null]]],
  ["Fricative", [["ɸ", "β"], ["f", "v"], ["θ", "ð"], ["s", "z"], ["ʃ", "ʒ"], ["ʂ", "ʐ"], ["ç", "ʝ"], ["x", "ɣ"], ["χ", "ʁ"], ["ħ", "ʕ"], ["h", "ɦ"]]],
  ["Lateral fricative", [[null, null], [null, null], [null, null], ["ɬ", "ɮ"], [null, null], [null, null], [null, null], [null, null], [null, null], [null, null], [null, null]]],
  ["Approximant", [[null, null], [null, "ʋ"], [null, null], [null, "ɹ"], [null, null], [null, "ɻ"], [null, "j"], [null, "ɰ"], [null, null], [null, null], [null, null]]],
  ["Lateral", [[null, null], [null, null], [null, null], [null, "l"], [null, null], [null, "ɭ"], [null, "ʎ"], [null, null], [null, null], [null, null], [null, null]]],
];

/** the segment sounding now in the current utterance */
function soundingSegment(): string | null {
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

function ConsonantChart(props: { onPad: (c: string) => void }) {
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(engine.latest ? soundingSegment() : null), 60);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="chart-scroll">
      <table className="ipa-chart">
        <thead>
          <tr>
            <th />
            {PLACES.map((p, i) => (
              <th key={p} scope="col" title={p} aria-label={p}>
                {PLACE_SHORT[i]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {CHART.map(([manner, cells]) => (
            <tr key={manner}>
              <th scope="row" title={manner} aria-label={manner}>
                {MANNER_SHORT[manner] ?? manner}
              </th>
              {cells.map((pair, i) => (
                <td key={i}>
                  {pair.map((sym, j) =>
                    sym ? (
                      <button key={j} className={`ipa${sym === now ? " now" : ""}`} onClick={() => props.onPad(sym)} title={`Say it between two vowels`}>
                        {sym}
                      </button>
                    ) : (
                      <span key={j} className="ipa-empty" />
                    ),
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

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

/** Speak mode's right column: the speak button, what to say, the gestural score, the consonant chart, the tube and folds. */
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

export function SpeakRight() {
  const body = useStore((s) => s.body);
  const f0 = useStore((s) => s.source.f0);
  const start = useStore((s) => s.start);
  // one language for Speak and Sing, kept with Sing's words
  const lang = useSing((s) => s.lang);
  const setLang = useSing((s) => s.setLang);
  // kept in a store, so the plugin saves them with the project and reads them on the audio thread
  const { text, ipa, chinese, xsampa, rate, edit } = useSpeech();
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
  const [trans, setTrans] = useState(currentPlan()?.transcription ?? "");
  const [vowel, setVowel] = useState("ɑ");
  const speaking = useSpeaking();
  const [recording, setRecording] = useState(false);
  const [clip, setClip] = useState<{ file: File; url: string } | null>(null);
  const recorder = useRef<AudioClip | null>(null);
  /** the speech has actually started since the clip was opened: now its end may close the clip */
  const armed = useRef(false);
  useEffect(() => onPlan((p) => setTrans(p?.transcription ?? "")), []);
  const ipaText = useMemo(() => (xsampa ? xsampaChineseToIpa(text) : text), [xsampa, text]);
  // historical/dialect letters are accepted but planned as their closest supported IPA
  const engineText = useMemo(() => canonicalIpa(ipaText), [ipaText]);
  // in IPA mode: the symbols in the box that the voice will not say, updated as the text changes
  const skipped = useMemo(() => (ipa || xsampa ? skippedLines(engineText) : []), [ipa, xsampa, engineText]);
  // in the Chinese mode: tone/group/IPA warnings and the effective local values, as the text changes
  const tone = useMemo(() => (chinese ? checkTone(engineText, { body, f0, rate }) : null), [chinese, engineText, body, f0, rate]);
  const shownTrans = chinese && tone ? tone.transcription : trans;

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
  const pad = async (c: string) => {
    if (inPlugin) return engine.pluginSayIpa(`ˈ${vowel}${c}${vowel}`);
    await start();
    if (!useStore.getState().started) return;
    speakPhrases([{ segments: tokenizeIpa(`ˈ${vowel}${c}${vowel}`), intonation: "flat" }], { body, rate, f0 });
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
          <Slider label="Rate" value={rate} min={0.5} max={1.8} onChange={setRate} format={(v) => `${v.toFixed(2)}×`} />
        </div>
        {/* the plugin reads Latin script as English (other scripts by their own front ends) */}
        {!inPlugin && <LangPick value={lang} onChange={pickLang} off={ipa || chinese} />}
        <Chip on={ipa && !xsampa} onClick={() => setIpa(!(ipa && !xsampa))}>
          Text is IPA
        </Chip>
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
              rows={2}
              className={xsampa ? "xsampa" : undefined}
              spellCheck={!ipa && !chinese && !xsampa}
              lang={ipa || chinese || xsampa ? undefined : lang}
              aria-label={xsampa ? "X-SAMPA Chinese tone IPA to speak" : chinese ? "Chinese tone IPA to speak" : ipa ? "IPA to speak" : "Text to speak"}
              placeholder={xsampa ? "Type Chinese X-SAMPA with tone values, for example ni_25 hAu_212" : chinese ? "Type IPA with tone values, for example ni25 hɑu212" : ipa ? "Type IPA, for example ˈhɛloʊ" : inPlugin ? "One line per note" : "Type something for the voice to say"}
            />
          </div>
          <div className="say-row">
            <div className="say-read">
              <p className="transcription" aria-live="polite">
                {shownTrans ? `/${shownTrans}/` : ""}
              </p>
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
      <Screen watch className="s-score" title="Gestural score">
        <ScoreView />
      </Screen>
      <Screen
        className="s-chart"
        title="Consonants"
        sub="Between two vowels"
        tools={
          <div className="vowel-pick" role="group" aria-label="Vowel around it">
            {["ɑ", "i", "u", "ə"].map((v) => (
              <Chip key={v} on={vowel === v} onClick={() => setVowel(v)} className="ipa-chip">
                {v}
              </Chip>
            ))}
          </div>
        }
      >
        <ConsonantChart onPad={(c) => void pad(c)} />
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
