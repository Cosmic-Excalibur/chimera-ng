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
  ["t", "t"], ["d", "d"], ["n", "n"], ["s", "s"], ["z", "z"],
  ["r", "r"], ["4", "ɾ"], ["l", "l"], ["l\\", "ɺ"], ["d_<", "ɗ"],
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
  ["c", "c"], [">\\", "ʡ"],
  // ---- clicks and the lateral flap ----
  ["O\\`", "ʘ"], ["|\\`", "ǀ"], ["!\\`", "ǃ"], ["=\\`", "ǂ"], ["|\\|\\`", "ǁ"],
  ["5", "ɫ"],
  // ---- vowels ----
  ["i", "i"], ["I", "ɪ"], ["e", "e"], ["E", "ɛ"], ["{", "æ"], ["a", "a"],
  ["A", "ɑ"], ["O", "ɔ"], ["o", "o"], ["U", "ʊ"], ["u", "u"],
  ["y", "y"], ["Y", "ʏ"], ["2", "ø"], ["9", "œ"], ["&", "ɶ"],
  ["@", "ə"], ["@\\", "ɘ"], ["@\\`", "ɚ"],
  ["3", "ɜ"], ["3\\", "ɞ"], ["3\\`", "ɝ"],
  ["V", "ʌ"], ["6", "ɐ"], ["7", "ɤ"], ["8", "ɵ"], ["M", "ɯ"],
  ["1", "ɨ"], ["}", "ʉ"], ["Q", "ɒ"],
  // ---- diacritics: articulation ----
  ["_N", "̼"], ["_d", "̪"], ["_a", "̺"], ["_m", "̻"],
  ["_+", "̟"], ["_-", "̠"], ["_r", "̝"], ["_o", "̞"],
  // ---- diacritics: phonation ----
  ["_t", "̤"], ["_0", "̥"], ["_v", "̬"], ["_k", "̰"],
  ["_h", "ʰ"], ["_n", "ⁿ"], ["_l", "ˡ"], ["_}", "̚"],
  // ---- diacritics: rounding, syllabicity, co-articulation, tongue root ----
  ["_w", "ʷ"], ["_O", "̹"], ["_c", "̜"],
  ["_=", "̩"], ["_^", "̯"],
  ["_j", "ʲ"], ["_G", "ˠ"], ["_e", "ˠ"], ["_?\\", "ˤ"], ["_?", "ˀ"],
  ["_~", "̃"], ["`", "˞"],
  ["_A", "̘"], ["_q", "̙"],
  ["_X", "̆"], ["_R_F", "˧˦˧"], ["_R", "˩˥"], ["_F", "˥˩"],
  ["_T", "˥"], ["_H", "˦"], ["_M", "˧"], ["_L", "˨"], ["_B", "˩"],
  // ---- suprasegmentals ----
  ["::", "ːː"], [":\\", "ˑ"], [":", "ː"],
  ["\"", "ˈ"], ["%", "ˌ"],
  ["-\\", "‿"], ["-", ""],
  ["<R>", "↗"], ["<F>", "↘"],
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
      out += hit[1];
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

const BOUNDARY = /[\s()[\]{}|.,?!;，。？！；、]/;

function isToneBoundary(ch: string): boolean {
  return BOUNDARY.test(ch);
}

/** Split the trailing Chinese tone digits from one X-SAMPA syllable. The base must keep at
 * least one character, so `1` (ɨ) stays a vowel and `15` is ɨ + tone 5; `55` is ɫ + tone 5. */
function splitChineseTone(token: string): [string, string] {
  const m = /^(.+?)([1-9]+)$/.exec(token);
  return m ? [m[1], m[2]] : [token, ""];
}

/**
 * X-SAMPA for the Chinese tone-IPA mode: convert the syllable bodies, but keep the tone digits
 * and the group annotations (`)51`, `)*1.2`, `)@1.2`, `)×0.8`) exactly as written.
 *
 * The Chinese tone syntax has no separator between IPA and tone, so a digit vowel such as X-SAMPA
 * `1` must be written as the IPA `ɨ` if it needs a tone (otherwise `15` is read as ɨ + tone 5).
 */
export function xsampaChineseToIpa(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; ) {
    const ch = input[i];
    if (ch === ")") {
      out += ch;
      i++;
      let j = i;
      while (j < input.length && /\s/.test(input[j])) j++;
      const rest = input.slice(j);
      const annotation = /^(?:[1-9¹²³⁴⁵⁶⁷⁸⁹˥˦˧˨˩]+(?:[*×@][0-9.]+)?|[*×@][0-9.]+)/.exec(rest);
      if (annotation) {
        out += input.slice(i, j) + annotation[0];
        i = j + annotation[0].length;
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
    const [base, tone] = splitChineseTone(token);
    out += xsampaToIpa(base) + tone;
    i = j;
  }
  return out;
}
