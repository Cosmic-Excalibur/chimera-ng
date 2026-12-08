# X-SAMPA for Chinese tone-IPA

Speak's Chinese mode accepts IPA plus Chao tone values. An optional **X-SAMPA** checkbox lets the
same box take ASCII X-SAMPA for the IPA body while **keeping the tone digits and group
annotations exactly as written**. When the checkbox is on, the textarea uses a code font
(Consolas, then Cascadia Mono / SFMono-Regular / Menlo / DejaVu Sans Mono, then monospace).

The default text is Chinese IPA (`ni25 hɑu212`); its X-SAMPA form is `ni25 hAu212`.

## Sources

The converter follows John C. Wells's X-SAMPA (1995) and the 1993 IPA chart:

- Wells, *Computer-coding the IPA: a proposed extension of SAMPA*:
  <http://www.phon.ucl.ac.uk/home/sampa/x-sampa.htm>
- Wells, PDF revision: <http://www.phon.ucl.ac.uk/home/sampa/ipasam-x.pdf>
- espeak-ng's X-SAMPA table (cross-check):
  <https://github.com/espeak-ng/espeak-ng/blob/master/docs/phonemes/xsampa.md>
- <https://en.wikipedia.org/wiki/X-SAMPA>

Implementation: `src/ui/xsampa.ts` (`xsampaToIpa`, `xsampaChineseToIpa`);
unit cases: `tests/xsampa.test.ts`.

## What is covered

- The 1993 consonant chart: stops, nasals, fricatives, lateral fricatives, approximants, flaps,
  trills, clicks, implosives and ejectives, including `s\\`` ʂ, `s\\` ɕ, `r\\`` ɻ, `L\\` ʟ, …
- The vowel chart: `i I e E { a A O o U u y Y 2 9 & @ 3 V 6 7 8 M 1 } Q`, plus `@\\` ɘ,
  `@\\`` ɚ, `3\\` ɞ, `3\\`` ɝ.
- Diacritics: aspiration, voicing/devoicing, breathy/creaky, nasalization, palatalization,
  velarization, pharyngealization, rounding, syllabicity, releases, tongue root, etc.
- Stress (`"`/`%`), length (`:`/`:\\`/`::`), linking (`-\\`), tone letters (`_T`–`_B`, `_R`,
  `_F`, `_R_F`), downstep/upstep and intonation arrows.
- The tie bar `_` and cluster separator `-` are removed; `t_s`/`t-s` both become `ts`, and
  `tS` becomes `tʃ`.

## Chinese tone syntax

`xsampaChineseToIpa` scans the Chinese tone-IPA syntax and converts only the syllable bodies:

| Input (X-SAMPA) | Output (IPA) |
|---|---|
| `ni25 hAu212` | `ni25 hɑu212` |
| `(ni25 hAu212)51` | `(ni25 hɑu212)51` |
| `(ni25 hAu212)51*1.2` | `(ni25 hɑu212)51*1.2` |
| `(s\\`51 pA55)51` | `(ʂ51 pɑ55)51` |

- Tone digits are trailing `[1-9]+` per syllable and are copied unchanged.
- Group annotations after `)` — tone digits, `*1.2`, `@1.2`, `×0.8`, superscript tone values —
  are copied unchanged.
- The syllable body is converted with the X-SAMPA table above. `hAu` becomes `hɑu`; `A` is ɑ.
- The Chinese parser then applies tones, groups, speed and the group-tone override as usual.
- **Digit vowels are ambiguous with tone digits.** A syllable `1` with no tone is X-SAMPA ɨ; a
  syllable `15` is read as ɨ + tone 5; `155` is ɨ + tone 55. If a digit vowel needs a tone and the
  split would be ambiguous, write the IPA letter instead (for example `ɨ55`).
- The X-SAMPA checkbox is for the **IPA body only**; the tone values are still the Chinese mode's
  five-level digits.

## UI behaviour

- Speak → Chinese mode → **X-SAMPA** checkbox. Checking it turns Chinese on if needed; unchecking
  converts the current X-SAMPA body back to IPA and leaves the Chinese mode on.
- The checkbox is a real `<input type="checkbox">` (not a chip) next to the Chinese chip.
- While checked, the textarea has `.xsampa` and the code-font stack above.
- The mode is saved with the Speak settings (`chimera-ng-speech`) and carried in share links as
  `xsampa=1` together with `chinese=1`.
- The plugin does not show the X-SAMPA checkbox; the web is the supported surface.
- Turning on `Text is IPA` or leaving the Chinese mode converts the X-SAMPA body to IPA, so the
  text is never silently reread in the wrong encoding.

## Limits

- Not every IPA symbol in the table is in CHIMERA's phoneme inventory; the normal `Not said` /
  `No sound yet` diagnostics expose the gap instead of approximating it.
- The converter is a text transform; it does not add new phonemes or gestures to the engine.
- The Chinese tone values are five-level digits (plus groups), not X-SAMPA tone letters. X-SAMPA
  `_T` … `_B` are converted to IPA tone letters for non-Chinese use.
