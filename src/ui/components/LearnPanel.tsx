import { useState } from "react";
import { engine } from "../../audio/AudioEngine.ts";
import { inPlugin } from "../../audio/pluginBridge.ts";
import { tokenizeIpa } from "../../wasm/engine.ts";
import { speakPhrases, useSpeech } from "../speech.ts";
import { useStore } from "../store.ts";
import { Chip, Screen } from "./Screen.tsx";
import { Segmented, Slider } from "./Controls.tsx";
import { TubeView } from "./TubeView.tsx";
import { Stroboscope } from "./Stroboscope.tsx";

// Pulmonic consonants: rows are manner, columns are place. Empty cells are null.
const PLACES = ["Bilabial", "Labiodental", "Dental", "Alveolar", "Postalveolar", "Alveolo-palatal", "Retroflex", "Palatal", "Velar", "Uvular", "Pharyngeal", "Glottal"];
const PLACE_SHORT = ["Bilab", "Labdent", "Dental", "Alveol", "Postalv", "Alv-pal", "Retrofl", "Palatal", "Velar", "Uvular", "Pharyn", "Glottal"];
const MANNER_SHORT: Record<string, string> = { "Lateral fricative": "Lat fric", Approximant: "Approx" };
const CONSONANTS: [string, (string | null)[][]][] = [
  ["Plosive", [["p", "b"], [null, null], ["t̪", null], ["t", "d"], [null, null], [null, null], ["ʈ", "ɖ"], ["c", "ɟ"], ["k", "g"], ["q", "ɢ"], [null, null], ["ʔ", null]]],
  ["Nasal", [[null, "m"], [null, "ɱ"], [null, null], [null, "n"], [null, null], [null, "ȵ"], [null, "ɳ"], [null, "ɲ"], [null, "ŋ"], [null, "ɴ"], [null, null], [null, null]]],
  ["Trill", [[null, "ʙ"], [null, null], [null, null], [null, "r"], [null, null], [null, null], [null, null], [null, null], [null, null], [null, "ʀ"], [null, null], [null, null]]],
  ["Tap", [[null, null], [null, null], [null, null], [null, "ɾ"], [null, null], [null, null], [null, "ɽ"], [null, null], [null, null], [null, null], [null, null], [null, null]]],
  ["Fricative", [["ɸ", "β"], ["f", "v"], [null, null], ["s", "z"], ["ʃ", "ʒ"], ["ɕ", "ʑ"], ["ʂ", "ʐ"], ["ç", "ʝ"], ["x", "ɣ"], ["χ", "ʁ"], ["ħ", "ʕ"], ["h", "ɦ"]]],
  ["Lateral fricative", [[null, null], [null, null], [null, null], [null, "ɬ"], [null, null], [null, null], [null, null], [null, null], [null, null], [null, null], [null, null], [null, null]]],
  ["Approximant", [[null, null], [null, "ʋ"], [null, null], [null, "ɹ"], [null, null], [null, null], [null, "ɻ"], [null, "j"], [null, "ɰ"], [null, null], [null, null], [null, null]]],
  ["Lateral", [[null, null], [null, null], [null, "l̪"], [null, "l"], [null, null], [null, null], [null, "ɭ"], [null, "ʎ"], [null, null], [null, null], [null, null], [null, null]]],
];
/** Co-articulated and secondary-articulation consonants in the same inventory. */
const CONSONANT_EXTRA = ["w", "ɥ", "ɫ"];

type AffricateRow = { place: string; voiceless?: string; voiced?: string };
const AFFRICATES: { kind: string; rows: AffricateRow[] }[] = [
  {
    kind: "Sibilant",
    rows: [
      { place: "Dental", voiceless: "t̪s̪", voiced: "d̪z̪" },
      { place: "Alveolar", voiceless: "ts", voiced: "dz" },
      { place: "Postalveolar", voiceless: "tʃ", voiced: "dʒ" },
      { place: "Alveolo-palatal", voiceless: "tɕ", voiced: "dʑ" },
      { place: "Retroflex", voiceless: "tʂ", voiced: "dʐ" },
    ],
  },
  {
    kind: "Non-sibilant",
    rows: [
      { place: "Bilabial", voiceless: "pɸ", voiced: "bβ" },
      { place: "Labiodental", voiceless: "pf", voiced: "bv" },
      { place: "Labiodental (b̪v)", voiced: "b̪v" },
      { place: "Dental", voiceless: "t̪θ", voiced: "d̪ð" },
      { place: "Retroflex", voiceless: "tɻ̝̊", voiced: "dɻ̝" },
      { place: "Palatal", voiceless: "cç", voiced: "ɟʝ" },
      { place: "Velar", voiceless: "kx", voiced: "gɣ" },
      { place: "Uvular", voiceless: "qχ", voiced: "ɢʁ" },
      { place: "Epiglottal", voiceless: "ʡħ", voiced: "ʡʕ" },
      { place: "Glottal", voiceless: "ʔh" },
    ],
  },
  {
    kind: "Lateral",
    rows: [
      { place: "Alveolar", voiceless: "tɬ", voiced: "dɮ" },
      { place: "Retroflex", voiceless: "ʈꞎ", voiced: "ɖ𝼅" },
      { place: "Palatal", voiceless: "c𝼆", voiced: "ɟʎ̝" },
      { place: "Velar", voiceless: "k𝼄", voiced: "gʟ̝" },
      { place: "Velar (kʟ̝̊)", voiceless: "kʟ̝̊" },
    ],
  },
  {
    kind: "Trilled",
    rows: [
      { place: "Bilabial", voiceless: "pʙ̥", voiced: "bʙ" },
      { place: "Dental–bilabial", voiceless: "t̪ʙ̥", voiced: "d̪ʙ" },
      { place: "Dental–alveolar", voiceless: "t̪r̥", voiced: "d̪r" },
      { place: "Alveolar", voiceless: "tr̥", voiced: "dr" },
      { place: "Retroflex", voiceless: "ʈɽ̊", voiced: "ɖɽ" },
      { place: "Epiglottal", voiceless: "ʡʜ", voiced: "ʡʢ" },
    ],
  },
  {
    kind: "Heterorganic",
    rows: [
      { place: "Bilabial–alveolar", voiceless: "ps", voiced: "bz" },
      { place: "Bilabial–postalveolar", voiceless: "pʃ", voiced: "bʒ" },
      { place: "Velar–alveolar", voiceless: "ks", voiced: "gz" },
      { place: "Velar–postalveolar", voiceless: "kʃ", voiced: "gʒ" },
    ],
  },
];

type VowelCell = [string | null, string | null] | null;
/** The IPA vowel quadrilateral: [unrounded, rounded] per cell. */
const VOWELS: [string, VowelCell, VowelCell, VowelCell][] = [
  ["Close", ["i", "y"], ["ɨ", "ʉ"], ["ɯ", "u"]],
  ["Near-close", ["ɪ", "ʏ"], null, [null, "ʊ"]],
  ["Close-mid", ["e", "ø"], ["ɘ", "ɵ"], ["ɤ", "o"]],
  ["Mid", null, ["ə", null], null],
  ["Open-mid", ["ɛ", "œ"], ["ɜ", "ɞ"], ["ʌ", "ɔ"]],
  ["Near-open", ["æ", null], ["ɐ", null], null],
  ["Open", ["a", "ɶ"], ["ä", null], ["ɑ", "ɒ"]],
];
const VOWEL_EXTRA = [
  ["ɿ", "apical dental"],
  ["ʅ", "apical retroflex"],
  ["ɝ", "rhotic"],
  ["ɚ", "rhotic"],
  ["iᶻ", "Suzhou fricative"],
  ["yᶻ", "Suzhou fricative"],
];

/** Click any symbol to hear it; consonants and affricates are said between two vowels. */
function ConsonantTable(props: { vowel: string; onPad: (c: string) => void }) {
  return (
    <>
      <div className="chart-scroll">
        <table className="ipa-chart consonant-chart">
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
            {CONSONANTS.map(([manner, cells]) => (
              <tr key={manner}>
                <th scope="row" title={manner} aria-label={manner}>
                  {MANNER_SHORT[manner] ?? manner}
                </th>
                {cells.map((pair, i) => (
                  <td key={i}>
                    {pair.map((sym, j) =>
                      sym ? (
                        <button key={j} className="ipa" onClick={() => props.onPad(sym)} title="Say it between two vowels">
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
      <div className="learn-extra">
        <span>Also in the inventory:</span>
        {CONSONANT_EXTRA.map((c) => (
          <button key={c} className="ipa" onClick={() => props.onPad(c)} title={`Say ${c} between two ${props.vowel}s`}>
            {c}
          </button>
        ))}
        <span className="learn-hint">Said as {props.vowel}–consonant–{props.vowel}. Click any symbol to hear it.</span>
      </div>
    </>
  );
}

function AffricateTable(props: { vowel: string; onPad: (c: string) => void }) {
  return (
    <>
      <div className="chart-scroll affricate-scroll">
        <table className="ipa-chart affricate-chart">
          <thead>
            <tr>
              <th>Place</th>
              <th>Voiceless</th>
              <th>Voiced</th>
            </tr>
          </thead>
          <tbody>
            {AFFRICATES.map((group) => (
              <AffricateGroup key={group.kind} group={group} onPad={props.onPad} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="learn-extra">
        <span className="learn-hint">All {AFFRICATES.reduce((n, g) => n + g.rows.reduce((m, r) => m + (r.voiceless ? 1 : 0) + (r.voiced ? 1 : 0), 0), 0)} affricates are one segment; click to hear one between {props.vowel}s.</span>
      </div>
    </>
  );
}

function AffricateGroup(props: { group: { kind: string; rows: AffricateRow[] }; onPad: (c: string) => void }) {
  const { group } = props;
  return (
    <>
      <tr className="group">
        <th colSpan={3}>{group.kind}</th>
      </tr>
      {group.rows.map((row) => (
        <tr key={row.place}>
          <th scope="row">{row.place}</th>
          {[row.voiceless, row.voiced].map((sym, i) => (
            <td key={i}>
              {sym ? (
                <button className="ipa" onClick={() => props.onPad(sym)} title="Say it between two vowels">
                  {sym}
                </button>
              ) : (
                <span className="ipa-empty" />
              )}
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function VowelTable(props: { onSay: (v: string) => void }) {
  return (
    <>
      <div className="chart-scroll">
        <table className="ipa-chart vowel-chart">
          <thead>
            <tr>
              <th />
              <th scope="col">Front</th>
              <th scope="col">Central</th>
              <th scope="col">Back</th>
            </tr>
          </thead>
          <tbody>
            {VOWELS.map(([row, front, central, back]) => (
              <tr key={row}>
                <th scope="row">{row}</th>
                {[front, central, back].map((cell, i) => (
                  <td key={i}>
                    {cell ? (
                      <span className="vowel-pair">
                        {cell[0] ? (
                          <button className="ipa" onClick={() => props.onSay(cell[0] as string)} title="Say this vowel">
                            {cell[0]}
                          </button>
                        ) : (
                          <span className="ipa-empty" />
                        )}
                        {cell[0] && cell[1] && <span className="vowel-dot" aria-hidden="true">•</span>}
                        {cell[1] ? (
                          <button className="ipa" onClick={() => props.onSay(cell[1] as string)} title="Say this vowel">
                            {cell[1]}
                          </button>
                        ) : (
                          cell[0] && <span className="ipa-empty" />
                        )}
                      </span>
                    ) : (
                      <span className="ipa-empty" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="learn-extra">
        <span>Also in the inventory:</span>
        {VOWEL_EXTRA.map(([v, kind]) => (
          <button key={v} className="ipa" onClick={() => props.onSay(v)} title={`Say ${v} (${kind})`}>
            {v}
          </button>
        ))}
        <span className="learn-hint">unrounded • rounded; extra rows are not in the IPA quadrilateral</span>
      </div>
    </>
  );
}

/** The Learn tab's right column: reference charts that can be heard, with the tube and folds below. */
export function LearnRight() {
  const start = useStore((s) => s.start);
  const body = useStore((s) => s.body);
  const f0 = useStore((s) => s.source.f0);
  const rate = useSpeech((s) => s.rate);
  const editSpeech = useSpeech((s) => s.edit);
  const [vowel, setVowel] = useState("ɑ");
  const [chart, setChart] = useState<"consonants" | "affricates" | "vowels">("consonants");

  const say = async (ipa: string) => {
    if (inPlugin) return engine.pluginSayIpa(ipa);
    await start();
    if (!useStore.getState().started) return;
    speakPhrases([{ segments: tokenizeIpa(ipa), intonation: "flat" }], { body, rate, f0 });
  };
  const onPad = (c: string) => void say(`ˈ${vowel}${c}${vowel}`);
  const onVowel = (v: string) => void say(`ˈ${v}`);

  return (
    <div className="right right-learn">
      <header className="learn-head">
        <div>
          <h1>Learn</h1>
          <p>The sound inventory the voice uses. Click a symbol to hear it.</p>
        </div>
        <div className="learn-rate">
          <Slider label="Rate" value={rate} min={0.5} max={1.8} onChange={(v) => editSpeech({ rate: v })} format={(v) => `${v.toFixed(2)}×`} />
        </div>
      </header>
      <div className="learn-nav">
        <Segmented<"consonants" | "affricates" | "vowels">
          label="Chart"
          value={chart}
          onChange={setChart}
          options={[
            { value: "consonants", label: "Consonants" },
            { value: "affricates", label: "Affricates" },
            { value: "vowels", label: "Vowels" },
          ]}
        />
        {chart !== "vowels" && (
          <div className="learn-pick" role="group" aria-label="Vowel around consonants">
            <span>Consonants between</span>
            {["ɑ", "i", "u", "ə"].map((v) => (
              <Chip key={v} on={vowel === v} onClick={() => setVowel(v)} className="ipa-chip">
                {v}
              </Chip>
            ))}
          </div>
        )}
      </div>
      {chart === "consonants" && (
        <Screen className="learn-screen" title="Consonants" sub="Pulmonic. Voiceless · voiced.">
          <ConsonantTable vowel={vowel} onPad={onPad} />
        </Screen>
      )}
      {chart === "affricates" && (
        <Screen className="learn-screen" title="Affricates" sub="One segment, not a stop + fricative">
          <AffricateTable vowel={vowel} onPad={onPad} />
        </Screen>
      )}
      {chart === "vowels" && (
        <Screen className="learn-screen" title="Vowels" sub="IPA quadrilateral. Unrounded · rounded.">
          <VowelTable onSay={onVowel} />
        </Screen>
      )}
      <Screen watch className="s-tube" title="Tube" sub="Glottis to lips">
        <TubeView />
      </Screen>
      <Screen watch className="s-folds" title="Vocal folds" sub="Slowed 100×">
        <Stroboscope />
      </Screen>
    </div>
  );
}
