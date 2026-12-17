/**
 * Historical/dialect IPA letters that CHIMERA's inventory does not model as separate phonemes.
 * They are canonicalised to the closest supported IPA before planning, so the spelling is
 * accepted and the voice still says the intended sound. The original text stays in the box.
 */
const ALIASES: ReadonlyArray<readonly [string, string]> = [
  // 1920s "curly-tail" alveolo-palatal series; the closest supported palatal phonemes:
  ["ȶ", "c"], // voiceless alveolo-palatal stop → palatal stop
  ["ȡ", "ɟ"], // voiced alveolo-palatal stop → palatal stop
  ["ȴ", "ʎ"], // alveolo-palatal lateral → palatal lateral
  // small-cap "between" vowels:
  ["ᴀ", "a"], // central low unrounded → open front/central a
  ["ᴇ", "e"], // between e and ɛ
  ["ᴏ", "o"], // between o and ɔ
  // rounded apical vowels: the apical constriction stays, the lips round and protrude.
  // The engine has no separate ʮ/ʯ vowel tables; `ɿʷ`/`ʅʷ` is the same sound with the
  // labialization gesture applied, instead of turning them into y/u.
  ["ʮ", "ɿʷ"], // rounded apical dental → labialized ɿ
  ["ʯ", "ʅʷ"], // rounded apical retroflex → labialized ʅ
  // syllabic/fricativised apical variants are the same apical vowels for the engine:
  ["ɿ̩", "ɿ"],
  ["ʅ̩", "ʅ"],
  ["z̩", "ɿ"],
  ["ʐ̩", "ʅ"],
  // devoiced apical variants keep the apical vowel quality here:
  ["ɿ̥", "ɿ"],
  ["ʅ̥", "ʅ"],
];

/** Map historical/dialect spellings to the closest IPA phoneme the engine models. */
export function canonicalIpa(input: string): string {
  let out = input;
  for (const [from, to] of ALIASES) out = out.split(from).join(to);
  return out;
}
