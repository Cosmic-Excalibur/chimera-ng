/**
 * X-SAMPA (Extended Speech Assessment Methods Phonetic Alphabet) → IPA.
 *
 * X-SAMPA is John C. Wells's 1995 ASCII encoding of the 1993 IPA chart. The table below is the
 * conversion this app implements; it covers the consonant and vowel charts, the diacritics,
 * stress/length and the tone letters. Longest match first, so `tS` and `s\`` win over `t`/`s`.
 *
 * Sources:
 * - Wells, Computer-coding the IPA: <http://www.phon.ucl.ac.uk/home/sampa/x-sampa.htm>
 * - Wells, PDF revision: <http://www.phon.ucl.ac.uk/home/sampa/ipasam-x.pdf>
 * - espeak-ng's X-SAMPA table: <https://github.com/espeak-ng/espeak-ng/blob/master/docs/phonemes/xsampa.md>
 * - <https://en.wikipedia.org/wiki/X-SAMPA>
 *
 * The output feeds the existing IPA tokenizer. Symbols the engine's inventory does not model are
 * reported by the normal IPA diagnostics instead of being silently invented.
 */

/** [X-SAMPA, IPA]. Keeping the tie bar out of the output is deliberate: the tokenizer reads
 * `ts`, `tS`, `t\s\`` as the affricate it knows. */
const TABLE: ReadonlyArray<readonly [string, string]> = [
  // ---- consonants: bilabial / labiodental / dental / alveolar ----
  ["p", "p"], ["b", "b"], ["m", "m"],
  ["p\\", "ɸ"], ["B", "β"], ["B\\", "ʙ"], ["b_<", "ɓ"],
  ["F", "ɱ"], ["v\\", "ʋ"], ["P", "ʋ"], ["W", "ʍ"], ["w", "w"], ["H", "ɥ"],
  ["f", "f"], ["v", "v"],
  ["T", "θ"], ["D", "ð"],
  ["t", "t"], ["d", "d"], ["n", "n"], ["n^", "ȵ"], ["s", "s"], ["z", "z"],
  ["r", "r"], ["r\\", "ɹ"], ["4", "ɾ"], ["l", "l"], ["l\\", "ɺ"], ["d_<", "ɗ"],
  ["L", "ʎ"], ["L\\", "ʟ"],
  ["t\\`", "ʈ"], ["d\\`", "ɖ"], ["n\\`", "ɳ"], ["s\\`", "ʂ"], ["z\\`", "ʐ"],
  ["r\\`", "ɻ"], ["r`", "ɽ"], ["l\\`", "ɭ"],
  ["s\\", "ɕ"], ["z\\", "ʑ"],
  ["C", "ç"], ["j\\", "ʝ"],
  ["S", "ʃ"], ["Z", "ʒ"],
  ["K", "ɬ"], ["K\\", "ɮ"],
  ["x", "x"], ["G", "ɣ"], ["x\\", "ɣ"], ["M\\", "ɰ"],
  ["j", "j"], ["J", "ɲ"], ["J\\", "ɟ"], ["J\\_<", "ʄ"],
  ["N", "ŋ"], ["N\\", "ɴ"], ["G\\", "ɢ"], ["G\\_<", "ʛ"],
  ["q", "q"], ["?", "ʔ"], ["?\\", "ʕ"], ["X\\", "ħ"], ["h", "h"], ["h\\", "ɦ"],
  ["H\\", "ʜ"], ["<\\", "ʢ"], ["X", "χ"], ["R", "ʁ"], ["R\\", "ʀ"],
  ["g", "g"], ["k", "k"], ["g_<", "ɠ"],
  ["c", "c"], ["t^", "ȶ"], ["d^", "ȡ"], ["l^", "ȴ"], [">\\", "ʡ"],
  // newer lateral/trilled affricates without a 1995 single-letter code: their compositional
  // X-SAMPA (wiki's L_0 / L\_0 / K\` / l`_r_0 forms, with the stop in front)
  ["cL_0", "c𝼆"], ["kL\\_0", "k𝼄"], ["kL\\_r_0", "kʟ̝̊"], ["tr\\_r_0", "tɻ̝̊"],
  ["d\\`K\\`", "ɖ𝼅"], ["t\\`l\\`_r_0", "ʈꞎ"], ["t\\`r\\`_0", "ʈɽ̊"],
  // ---- clicks and the lateral flap ----
  ["O\\`", "ʘ"], ["|\\`", "ǀ"], ["!\\`", "ǃ"], ["=\\`", "ǂ"], ["|\\|\\`", "ǁ"],
  ["5", "ɫ"],
  // ---- vowels ----
  ["i", "i"], ["I", "ɪ"], ["e", "e"], ["E", "ɛ"], ["{", "æ"], ["a", "a"],
  ["A", "ɑ"], ["A^", "ᴀ"], ["O", "ɔ"], ["O^", "ᴏ"], ["o", "o"], ["E^", "ᴇ"], ["U", "ʊ"], ["u", "u"],
  ["y", "y"], ["Y", "ʏ"], ["2", "ø"], ["9", "œ"], ["&", "ɶ"],
  ["@", "ə"], ["@\\", "ɘ"], ["@\\`", "ɚ"],
  ["3", "ɜ"], ["3\\", "ɞ"], ["3\\`", "ɝ"],
  ["V", "ʌ"], ["6", "ɐ"], ["7", "ɤ"], ["8", "ɵ"], ["M", "ɯ"],
  ["1", "ɨ"], ["1^", "ɿ"], ["1^w", "ʮ"], ["2^", "ʅ"], ["2^w", "ʯ"], ["}", "ʉ"], ["Q", "ɒ"],
  // ---- diacritics: articulation ----
  ["_N", "̼"], ["_d", "̪"], ["_a", "̺"], ["_m", "̻"],
  ["_+", "̟"], ["_-", "̠"], ["_r", "̝"], ["_o", "̞"],
  // ---- diacritics: phonation ----
  ["_t", "ʱ"], ["_t", "̤"], ["_0", "̥"], ["_v", "̬"], ["_k", "̰"], ["_x", "̽"],
  ["_h", "ʰ"], ["_n", "ⁿ"], ["_l", "ˡ"], ["_}", "̚"],
  // ---- diacritics: rounding, syllabicity, co-articulation, tongue root ----
  ["_w", "ʷ"], ["_O", "̹"], ["_c", "̜"],
  ["_=", "̩"], ["_^", "̯"],
  ["_j", "ʲ"], ["_G", "ˠ"], ["_e", "̴"], ["_?\\", "ˤ"], ["_?", "ˀ"], ["_f", "↘"],
  ["_~", "̃"], ["`", "˞"], ["_z", "ᶻ"],
  ["_A", "̘"], ["_q", "̙"], ["_\"", "̈"],
  ["_X", "̆"], ["_B_L", "᷅"], ["_H_T", "᷄"], ["_R_F", "᷈"],
  ["_/", "̌"], ["_R", "̌"], ["_F", "̂"],
  ["_T", "̋"], ["_H", "́"], ["_M", "̄"], ["_L", "̀"], ["_B", "̏"],
  // ---- suprasegmentals ----
  ["::", "ːː"], [":\\", "ˑ"], [":", "ː"],
  ["\"", "ˈ"], ["%", "ˌ"],
  ["-\\", "‿"], ["-", ""], ["=", "̩"],
  ["<R>", "↗"], ["<F>", "↘"], ["<^>", "ꜛ"], ["<!>", "ꜜ"], ["</>", "↗"], ["<\\>", "↘"],
  ["<T>", "˥"], ["<H>", "˦"], ["<M>", "˧"], ["<L>", "˨"], ["<B>", "˩"],
  ["<BT>", "˩˥"], ["<TB>", "˥˩"], ["<HT>", "˧˥"], ["<BL>", "˩˧"], ["<HTH>", "˧˥˧"],
  ["!\\`", "ǃ"], ["!", "ꜜ"], ["^", "ꜛ"],
  ["~", "̃"], ["'", "ʲ"],
  // ---- implosives whose IPA is a single letter ----
  ["_>", "ʼ"], ["_<", ""],
];

const SORTED = [...TABLE].sort((a, b) => b[0].length - a[0].length);

/** Convert an X-SAMPA string to IPA. Unknown characters are left for the IPA diagnostics. */
export function xsampaToIpa(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; ) {
    const rest = input.slice(i);
    const hit = SORTED.find(([k]) => k.length > 0 && rest.startsWith(k));
    if (hit) {
      // `_t` is one X-SAMPA breathy-voice code; IPA writes it as the combining diaeresis below
      // after a vowel (`a̤`) and as the modifier letter ʱ after a consonant (`bʱ`).
      if (hit[0] === "_t") {
        const base = [...out].reverse().find((c) => !/[\s/\[\]|.,]/u.test(c) && !/[\p{M}ːˑˈˌ˥˦˧˨˩]/u.test(c));
        out += base && "iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒɝɚɿʅʮʯ".includes(base) ? "̤" : "ʱ";
      } else {
        out += hit[1];
      }
      i += hit[0].length;
      continue;
    }
    const ch = input[i];
    // `_` is the tie bar and `-` separates a cluster; the tokenizer does not need either.
    if (ch !== "_" && ch !== "-") out += ch;
    i++;
  }
  return out;
}

const BOUNDARY = /[\s()[\]，。？！；、,;]/;

function isToneBoundary(ch: string): boolean {
  return BOUNDARY.test(ch);
}

const TONE_CHARS = "1-9¹²³⁴⁵⁶⁷⁸⁹˥˦˧˨˩";
const TONE_VALUE_CHARS = `[${TONE_CHARS}]`;
const TONE_VALUE: Record<string, string> = {
  "1": "1", "2": "2", "3": "3", "4": "4", "5": "5", "6": "6", "7": "7", "8": "8", "9": "9",
  "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9",
  "˥": "5", "˦": "4", "˧": "3", "˨": "2", "˩": "1",
};
const XSAMPA_TONES: ReadonlyArray<readonly [string, string]> = [
  ["_R_F", "343"], ["_R", "15"], ["_F", "51"],
  ["_T", "5"], ["_H", "4"], ["_M", "3"], ["_L", "2"], ["_B", "1"],
];
/** X-SAMPA tone: the Chinese `_`+values extension, or the standard `_T…_B`/`_R`/`_F`/`_R_F`. */
const XSAMPA_TONE_ATOM = `(?:_${TONE_VALUE_CHARS}+|_(?:R_F|R|F|T|H|M|L|B))`;
/** IPA tone: unprefixed values, the standard X-SAMPA tone marks, or `_`+values. */
const IPA_TONE_ATOM = `(?:${XSAMPA_TONE_ATOM}|${TONE_VALUE_CHARS})`;

/** Inverse of the X-SAMPA table, choosing the shortest spelling for duplicate IPA symbols. */
const IPA_TO_XSAMPA = new Map<string, string>();
for (const [x, ipa] of TABLE) {
  if (ipa.length > 0 && !IPA_TO_XSAMPA.has(ipa)) IPA_TO_XSAMPA.set(ipa, x);
}

const IPA_XSAMPA_KEYS = [...IPA_TO_XSAMPA.keys()].sort((a, b) => b.length - a.length);

/** Chinese extensions that the 1995 X-SAMPA table does not contain:
 * `1^` = ɿ (apical dental vowel), `2^` = ʅ (apical retroflex vowel), `n^` = ȵ (日母). */
const IPA_CHINESE_TO_XSAMPA = new Map(IPA_TO_XSAMPA);
IPA_CHINESE_TO_XSAMPA.set("ɿ", "1^");
IPA_CHINESE_TO_XSAMPA.set("ʅ", "2^");
IPA_CHINESE_TO_XSAMPA.set("ȵ", "n^");
const IPA_CHINESE_KEYS = [...IPA_CHINESE_TO_XSAMPA.keys()].sort((a, b) => b.length - a.length);

function applyMap(input: string, map: ReadonlyMap<string, string>, keys: string[]): string {
  let out = "";
  for (let i = 0; i < input.length; ) {
    const key = keys.find((k) => input.startsWith(k, i));
    if (key) {
      out += map.get(key) ?? key;
      i += key.length;
    } else {
      out += input[i];
      i++;
    }
  }
  return out;
}

/** Convert IPA to X-SAMPA (general; uses the standard values, no Chinese `1^`/`2^`). */
export function ipaToXsampa(input: string): string {
  return applyMap(input, IPA_TO_XSAMPA, IPA_XSAMPA_KEYS);
}

/** Convert the IPA body for the Chinese mode, including the `1^`/`2^`/`n^` extensions. */
function ipaChineseBaseToXsampa(base: string): string {
  return applyMap(base, IPA_CHINESE_TO_XSAMPA, IPA_CHINESE_KEYS);
}

/** Convert one X-SAMPA body for the Chinese mode: standard X-SAMPA plus `1^`/`2^`/`n^`. */
function xsampaChineseBaseToIpa(base: string): string {
  return xsampaToIpa(base);
}

/** Normalise one tone suffix to ASCII digits. `_25` is Chinese X-SAMPA; `25`, `⁵¹`, `˥˩` are
 * IPA; `_T`, `_L`, `_F`, `_R_F` are standard X-SAMPA tone marks. */
function normalizeTone(tone: string): string {
  let s = tone;
  if (new RegExp(`^_${TONE_VALUE_CHARS}`).test(s)) s = s.slice(1);
  let out = "";
  for (let i = 0; i < s.length; ) {
    const hit = XSAMPA_TONES.find(([k]) => s.startsWith(k, i));
    if (hit) {
      // `_t` is one X-SAMPA breathy-voice code; IPA writes it as the combining diaeresis below
      // after a vowel (`a̤`) and as the modifier letter ʱ after a consonant (`bʱ`).
      if (hit[0] === "_t") {
        const base = [...out].reverse().find((c) => !/[\s/\[\]|.,]/u.test(c) && !/[\p{M}ːˑˈˌ˥˦˧˨˩]/u.test(c));
        out += base && "iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒɝɚɿʅʮʯ".includes(base) ? "̤" : "ʱ";
      } else {
        out += hit[1];
      }
      i += hit[0].length;
      continue;
    }
    out += TONE_VALUE[s[i]] ?? s[i];
    i++;
  }
  return out;
}

/**
 * Split the trailing tone suffix from one syllable.
 * IPA: `ni25`, `ni⁵¹`, `ni˥˩`; X-SAMPA: `ni_25`, `ni_L`. In X-SAMPA an unprefixed digit is a
 * vowel (`1` = ɨ, `5` = ɫ) and is never taken as a tone.
 */
function splitToneSuffix(token: string, mode: "ipa" | "xsampa"): [string, string] {
  const atom = mode === "ipa" ? IPA_TONE_ATOM : XSAMPA_TONE_ATOM;
  const m = new RegExp(`^(.+?)((?:${atom})+)$`).exec(token);
  return m ? [m[1], token.slice(m[1].length)] : [token, ""];
}

/** Convert syllable bodies, tone suffixes and `)` group annotations. Tone values always become
 * ASCII digits; `tonePrefix` is `_` for X-SAMPA output and empty for IPA output. */
function convertChineseBodies(
  input: string,
  convertBase: (base: string) => string,
  mode: "ipa" | "xsampa",
  tonePrefix: "" | "_",
): string {
  const atom = mode === "ipa" ? IPA_TONE_ATOM : XSAMPA_TONE_ATOM;
  let out = "";
  for (let i = 0; i < input.length; ) {
    const ch = input[i];
    if (ch === "[") {
      const close = input.indexOf("]", i + 1);
      if (close >= 0) {
        // A custom tone name is not X-SAMPA to convert. Keep the bracket and its text verbatim;
        // `ni_[name]` is the X-SAMPA spelling with the tone prefix, `ni[name]` also works. The
        // engine's tone parser sees the same `[name]` in IPA either way.
        if (mode === "xsampa" && out.endsWith("_")) out = out.slice(0, -1);
        out += input.slice(i, close + 1);
        i = close + 1;
        continue;
      }
    }
    if (ch === ")") {
      out += ch;
      i++;
      let j = i;
      while (j < input.length && /\s/.test(input[j])) j++;
      const rest = input.slice(j);
      const annotation = new RegExp(`^(?:(?:${atom})+(?:[*×@][0-9.]+)?|[*×@][0-9.]+)`).exec(rest);
      if (annotation) {
        const text = annotation[0];
        const speed = /[*×@][0-9.]+$/.exec(text);
        const tone = speed ? text.slice(0, speed.index) : text;
        out += input.slice(i, j) + (tone ? tonePrefix + normalizeTone(tone) : "") + (speed?.[0] ?? "");
        i = j + text.length;
      }
      continue;
    }
    if (isToneBoundary(ch)) {
      out += ch;
      i++;
      continue;
    }
    let j = i;
    while (j < input.length && !isToneBoundary(input[j]) && input[j] !== ")") j++;
    const token = input.slice(i, j);
    const [base, tone] = splitToneSuffix(token, mode);
    out += convertBase(base) + (tone ? tonePrefix + normalizeTone(tone) : "");
    i = j;
  }
  return out;
}

/** X-SAMPA → Chinese IPA. Tones are written `_`+value in X-SAMPA and become plain digits in IPA. */
export function xsampaChineseToIpa(input: string): string {
  return convertChineseBodies(input, xsampaChineseBaseToIpa, "xsampa", "");
}

/** Chinese IPA → X-SAMPA. Tones become `_`+digits to stay distinct from digit vowels. */
export function ipaChineseToXsampa(input: string): string {
  return convertChineseBodies(input, ipaChineseBaseToXsampa, "ipa", "_");
}
