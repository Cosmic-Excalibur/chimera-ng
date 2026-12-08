# X-SAMPA input

Speak has an optional **X-SAMPA** input mode: the box takes ASCII X-SAMPA, converts it to IPA,
and feeds the existing IPA planner. When the mode is active the textarea uses a code font
(Consolas, then Cascadia Mono / SFMono-Regular / Menlo / DejaVu Sans Mono, then monospace).

## Sources

The converter follows John C. Wells's X-SAMPA (1995) and the 1993 IPA chart:

- Wells, *Computer-coding the IPA: a proposed extension of SAMPA*:
  <http://www.phon.ucl.ac.uk/home/sampa/x-sampa.htm>
- Wells, PDF revision: <http://www.phon.ucl.ac.uk/home/sampa/ipasam-x.pdf>
- espeak-ng's X-SAMPA table (cross-check):
  <https://github.com/espeak-ng/espeak-ng/blob/master/docs/phonemes/xsampa.md>
- <https://en.wikipedia.org/wiki/X-SAMPA>

The implementation table is `src/ui/xsampa.ts`; the unit cases are `tests/xsampa.test.ts`.

## What is covered

- The 1993 consonant chart: stops, nasals, fricatives, lateral fricatives, approximants, flaps,
  trills, clicks, implosives and ejectives, including the `\`` and `\` symbols (`s\`` ʂ,
  `s\` ɕ, `r\`` ɻ, `L\` ʟ, …).
- The vowel chart: `i I e E { a A O o U u y Y 2 9 & @ 3 V 6 7 8 M 1 } Q`, plus `@\` ɘ,
  `@\`` ɚ, `3\` ɞ, `3\`` ɝ.
- Diacritics: aspiration, voicing/devoicing, breathy/creaky, nasalization, palatalization,
  velarization, pharyngealization, rounding, syllabicity, releases, tongue root, etc.
- Stress (`"`/`%`), length (`:`/`:\`/`::`), linking (`-\`), tone letters (`_T`–`_B`, `_R`,
  `_F`, `_R_F`), downstep/upstep and the intonation arrows.
- The tie bar `_` and the cluster separator `-` are removed; `t_s`/`t-s` both become `ts`, and
  `tS` becomes `tʃ`.

Examples:

| X-SAMPA | IPA |
|---|---|
| `"hEloU` | `ˈhɛloʊ` |
| `tS` | `tʃ` |
| `dZ` | `dʒ` |
| `aI` | `aɪ` |
| `a~` | `ã` |
| `k_h` | `kʰ` |
| `t_s` | `ts` |
| `b_<` | `ɓ` |
| `p_>` | `pʼ` |
| `s\`` | `ʂ` |
| `s\` | `ɕ` |
| `1` | `ɨ` |
| `3` | `ɜ` |
| `@` | `ə` |
| `O\`` | `ʘ` |
| `|\|\`` | `ǁ` |

The conversion covers the complete mapping in `src/ui/xsampa.ts`; the examples above are a
sample. The **engine's inventory** still decides which IPA symbols are pronounceable: unsupported symbols are reported by the normal `Not said` /
`No sound yet` diagnostics, not silently invented.

## UI behaviour

- Speak → **X-SAMPA** chip. It is optional and mutually exclusive with the Chinese mode; the
  underlying flag is IPA, so the normal planning and diagnostics apply.
- While active the textarea has `.xsampa` and the code-font stack above. The `Text is IPA` chip is
  visually off; clicking it (or turning X-SAMPA off) converts the current box to IPA.
- The mode is saved with the other Speak settings (`chimera-ng-speech`) and in share links as
  `xsampa=1`.
- The plugin does not show the X-SAMPA chip; the web is the supported surface.

## Limits

- X-SAMPA tone letters are converted to IPA tone letters. Chinese tone values (the `25`/`212`
  digits used by the Chinese mode) are a separate input mode, not X-SAMPA.
- Not every IPA symbol in the table is in CHIMERA's phoneme inventory; the diagnostics expose the
  gap instead of approximating it.
- The converter is a text transform; it does not add new phonemes or gestures to the engine.
