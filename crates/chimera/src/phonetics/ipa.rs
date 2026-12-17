//! IPA string → segments (stress ˈ ˌ, length ː, tie bars, affricates, diphthongs, word gaps).

use super::Segment;
use super::inventory::{Manner, PhonemeDef};
use serde::Deserialize;
use std::collections::{HashMap, HashSet};
use std::sync::OnceLock;

const VOWEL_CHARS: &str = "iyɨʉɯuɪʏʊeøɘɵɤoəɛœɜɞʌɔæɐaɶɑɒɝɚɿʅʮʯ";
const MULTI: [&str; 62] = ["tʃ", "dʒ", "ts", "dz", "pf", "tɕ", "dʑ", "tʂ", "dʐ", "aɪ", "aʊ", "ɔɪ", "eɪ", "oʊ", "t̪s̪", "d̪z̪", "pɸ", "bβ", "b̪v", "t̪θ", "d̪ð", "tɻ̝̊", "dɻ̝", "cç", "ɟʝ", "kx", "gɣ", "qχ", "ɢʁ", "ʡħ", "ʡʕ", "ʔh", "tɬ", "dɮ", "ʈꞎ", "ɖ𝼅", "c𝼆", "ɟʎ̝", "k𝼄", "gʟ̝", "pʙ̥", "bʙ", "tr̥", "dr", "ʈɽ̊", "ɖɽ", "ʡʜ", "ʡʢ", "ps", "bz", "pʃ", "bʒ", "ks", "gz", "kʃ", "gʒ", "bv", "t̪ʙ̥", "d̪ʙ", "t̪r̥", "d̪r", "kʟ̝̊"];
const ALIASES: [(&str, &str); 11] = [("t̠ʃ", "tʃ"), ("d̠ʒ", "dʒ"), ("t̠ɕ", "tɕ"), ("d̠ʑ", "dʑ"), ("p̪f", "pf"), ("ʈʂ", "tʂ"), ("ɖʐ", "dʐ"), ("ɡ", "g"), ("ʧ", "tʃ"), ("ʤ", "dʒ"), ("ɐ̯", "ɐ")];

/// combining tilde and combining diaeresis below: the vowel before them is nasalized, breathy
const NASALIZED: char = '\u{303}';
const BREATHY: char = '\u{324}';
/// combining inverted breve below (non-syllabic, `aɪ̯`) and combining vertical line below (syllabic,
/// `bʌtn̩`): in most dictionary IPA, and the voice says the sound they mark, so they are never reported
const NONSYLLABIC: char = '\u{32F}';
const SYLLABIC: char = '\u{329}';
/// NFC composes these vowels with their mark into one code point; the tokenizer reads them as the
/// vowel and the mark (those that don't compose, like ɛ̃, arrive as two)
const PRECOMPOSED: [(&str, &str); 52] = [("á", "a\u{301}"), ("é", "e\u{301}"), ("í", "i\u{301}"), ("ó", "o\u{301}"), ("ú", "u\u{301}"), ("ý", "y\u{301}"), ("à", "a\u{300}"), ("è", "e\u{300}"), ("ì", "i\u{300}"), ("ò", "o\u{300}"), ("ù", "u\u{300}"), ("â", "a\u{302}"), ("ê", "e\u{302}"), ("î", "i\u{302}"), ("ô", "o\u{302}"), ("û", "u\u{302}"), ("ā", "a\u{304}"), ("ē", "e\u{304}"), ("ī", "i\u{304}"), ("ō", "o\u{304}"), ("ū", "u\u{304}"), ("ă", "a\u{306}"), ("ĕ", "e\u{306}"), ("ĭ", "i\u{306}"), ("ŏ", "o\u{306}"), ("ŭ", "u\u{306}"), ("ǎ", "a\u{30C}"), ("ě", "e\u{30C}"), ("ǐ", "i\u{30C}"), ("ǒ", "o\u{30C}"), ("ǔ", "u\u{30C}"), ("ä", "a\u{308}"), ("ë", "e\u{308}"), ("ï", "i\u{308}"), ("ö", "o\u{308}"), ("ü", "u\u{308}"), ("ÿ", "y\u{308}"), ("ő", "o\u{30B}"), ("ű", "u\u{30B}"), ("ȁ", "a\u{30F}"), ("ȅ", "e\u{30F}"), ("ȉ", "i\u{30F}"), ("ȍ", "o\u{30F}"), ("ȕ", "u\u{30F}"), ("ñ", "n\u{303}"), ("ã", "a\u{303}"), ("õ", "o\u{303}"), ("ẽ", "e\u{303}"), ("ĩ", "i\u{303}"), ("ũ", "u\u{303}"), ("ỹ", "y\u{303}"), ("ṳ", "u\u{324}")];

/// no audible release: a stop or affricate held closed (IPA U+031A, `k̚`)
const UNRELEASED: char = '\u{31A}';

/// Every other X-SAMPA diacritic that has a combining IPA mark: the mark name the planner reads.
/// The dedicated fields above keep their old marks (tilde, diaeresis below, unreleased, syllabic).
const MARK_NAMES: &[(char, &str)] = &[
    ('\u{325}', "devoiced"),
    ('\u{32C}', "voiced"),
    ('\u{330}', "creaky"),
    ('\u{32A}', "dental"),
    ('\u{33A}', "apical"),
    ('\u{33B}', "laminal"),
    ('\u{33C}', "linguolabial"),
    ('\u{31F}', "advanced"),
    ('\u{320}', "retracted"),
    ('\u{31D}', "raised"),
    ('\u{31E}', "lowered"),
    ('\u{339}', "more_rounded"),
    ('\u{31C}', "less_rounded"),
    ('\u{2E0}', "velarized"),
    ('\u{2E4}', "pharyngealized"),
    ('\u{2C0}', "glottalized"),
    ('\u{2DE}', "rhoticized"),
    ('\u{318}', "atr"),
    ('\u{319}', "rtr"),
    ('\u{308}', "centralized"),
    ('\u{334}', "velarized"),
    ('\u{306}', "extra_short"),
    ('\u{33D}', "mid_centralized"),
    ('\u{2E1}', "lateral_release"),
    ('\u{207F}', "nasal_release"),
    ('\u{2BC}', "ejective"),
    ('\u{30C}', "tone_rising"),
    ('\u{1DC5}', "tone_low_rising"),
    ('\u{1DC4}', "tone_high_rising"),
    ('\u{1DC8}', "tone_rising_falling"),
    ('\u{30F}', "tone_extra_low"),
    ('\u{301}', "tone_high"),
    ('\u{300}', "tone_low"),
    ('\u{304}', "tone_mid"),
    ('\u{30B}', "tone_extra_high"),
    ('\u{302}', "tone_falling"),
];

/// Modifier letters X-SAMPA emits after the base sound rather than as combining marks.
const MODIFIER_MARKS: &[(char, &str)] = &[
    ('\u{2E0}', "velarized"),
    ('\u{2E4}', "pharyngealized"),
    ('\u{2C0}', "glottalized"),
    ('\u{2DE}', "rhoticized"),
    ('\u{2E1}', "lateral_release"),
    ('\u{207F}', "nasal_release"),
    ('\u{2BC}', "ejective"),
    ('\u{1DBB}', "fricative_vowel"),
];

fn mark_name(c: char) -> Option<&'static str> {
    MARK_NAMES.iter().find(|(m, _)| *m == c).map(|(_, n)| *n)
}

fn modifier_name(c: char) -> Option<&'static str> {
    MODIFIER_MARKS.iter().find(|(m, _)| *m == c).map(|(_, n)| *n)
}

fn tone_letter_name(c: char) -> Option<&'static str> {
    match c {
        '˥' => Some("tone_extra_high"),
        '˦' => Some("tone_high"),
        '˧' => Some("tone_mid"),
        '˨' => Some("tone_low"),
        '˩' => Some("tone_extra_low"),
        'ꜛ' => Some("upstep"),
        'ꜜ' => Some("downstep"),
        '↗' => Some("global_rise"),
        '↘' => Some("global_fall"),
        _ => None,
    }
}

fn add_mark(seg: &mut Segment, name: &str) {
    let marks = seg.marks.get_or_insert_with(Vec::new);
    if !marks.iter().any(|m| m == name) {
        marks.push(name.to_string());
    }
}

/// Canonical combining marks, plus the three Latin tone ligatures X-SAMPA uses.
fn is_combining(c: char) -> bool {
    ('\u{300}'..='\u{36F}').contains(&c) || matches!(c, '\u{1DC4}' | '\u{1DC5}' | '\u{1DC8}')
}

/// labialization, the lips rounded and protruded as a second gesture (IPA ʷ, X-SAMPA `_w`)
const LABIALIZED: char = 'ʷ';

/// Calibrated vowels whose IPA is a base letter plus a combining mark (vowel_data.rs): the
/// tokenizer composes them, so the calibrated keys can be reached by typing. Only these exact
/// pairs compose; any other mark on a letter is still reported as unread.
const MARKED_VOWELS: [(&str, char, &str); 5] = [("u", '\u{320}', "u̠"), ("ʊ", '\u{320}', "ʊ̠"), ("ɑ", '\u{320}', "ɑ̠"), ("æ", '\u{31E}', "æ̞"), ("u", '\u{31D}', "u̝")];

fn known() -> &'static HashSet<&'static str> {
    static K: OnceLock<HashSet<&'static str>> = OnceLock::new();
    K.get_or_init(|| {
        let mut k: HashSet<&'static str> = super::inventory::consonant_symbols().iter().copied().collect();
        for (i, c) in VOWEL_CHARS.char_indices() {
            k.insert(&VOWEL_CHARS[i..i + c.len_utf8()]);
        }
        k.extend(MULTI);
        for &(_, _, marked) in &MARKED_VOWELS {
            k.insert(marked);
        }
        k
    })
}

/// Force the tables (the known-symbol set and the NFC data), so nothing initialises lazily later.
pub fn init() {
    known();
    nfc_tables();
}

pub fn tokenize_ipa(input: &str) -> Vec<Segment> {
    tokenize(input, &mut Gaps::default())
}

/// What `tokenize` leaves out of its input without a word.
#[derive(Default)]
struct Gaps {
    /// symbols it does not know
    unknown: Vec<String>,
    /// letters that carried a combining mark it does not model, and marks it reads written after a
    /// sound they do not apply to (shown with that sound)
    marked: Vec<String>,
}

fn add(list: &mut Vec<String>, item: String) {
    if !list.contains(&item) {
        list.push(item);
    }
}

/// A lone combining mark is shown on a dotted circle, so it is visible.
fn shown(s: &str) -> String {
    if s.chars().next().is_some_and(is_combining) { format!("\u{25CC}{s}") } else { s.to_string() }
}

impl Gaps {
    /// A mark the tokenizer reads, written after a sound it does not apply to (ʲ after a vowel, ʱ
    /// after a voiceless stop): reported with that sound, or alone when no sound precedes it.
    fn ignore(&mut self, after: Option<&Segment>, mark: char) {
        add(
            &mut self.marked,
            match after {
                Some(s) if s.ipa != "_" => format!("{}{mark}", s.ipa),
                _ => shown(&mark.to_string()),
            },
        );
    }
}

/// What the engine will not say as written in a piece of IPA text (see [`skipped_ipa`]).
#[derive(Clone, Debug, Default, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SkippedIpa {
    /// symbols the tokenizer does not know (a tone letter, a click, a capital, a typo): dropped
    pub unknown: Vec<String>,
    /// symbols the tokenizer knows and the planner has no sound for (a vowel letter without a
    /// calibrated vowel): dropped
    pub no_sound: Vec<String>,
    /// letters written with a mark the engine does not model (a devoicing ring; not the syllabic and
    /// non-syllabic marks `n̩` `ɪ̯`, which are in most dictionary IPA and the voice says the sound),
    /// or a mark it reads written where it cannot apply (`ʲ` after a vowel, `ʱ` after a voiceless
    /// stop), shown with the letter: the letter is said, the mark is not
    pub ignored_marks: Vec<String>,
}

impl SkippedIpa {
    pub fn is_empty(&self) -> bool {
        self.unknown.is_empty() && self.no_sound.is_empty() && self.ignored_marks.is_empty()
    }

    /// One line per kind that is not empty, ready to print after `warning: `. The labels are the
    /// ones the Speak notice shows (`Not said`, `No sound yet`, `Mark ignored`).
    pub fn warnings(&self) -> Vec<String> {
        let mut out = Vec::new();
        let mut line = |what: &str, items: &[String]| {
            if !items.is_empty() {
                out.push(format!("{what}: {}", items.join(" ")));
            }
        };
        line("not said", &self.unknown);
        line("no sound yet", &self.no_sound);
        line("mark ignored", &self.ignored_marks);
        out
    }
}

/// Whether the planner has a sound for a symbol `tokenize_ipa` can emit: a calibrated vowel for
/// some body, a diphthong made of them, or a consonant in the inventory.
fn has_sound(sym: &str) -> bool {
    use crate::anatomy::human::BodyMix;
    [BodyMix::MALE, BodyMix::FEMALE, BodyMix::CHILD].into_iter().any(|b| super::planner::is_vowel(sym, b)) || consonant(sym).is_some()
}

/// What the engine will not say as written in `input`, in input order, each item once: symbols it
/// does not know at all, symbols it knows but has no sound for (derived: `tokenize_ipa` emits
/// them and the planner has no vowel or consonant for them, so the list shrinks as sounds are
/// added), and marks it does not model or cannot apply (the letter is said, the mark is not).
/// The syllabic and non-syllabic marks (U+0329 `n̩`, U+032F `ɪ̯`) are the exception: they are in most
/// dictionary IPA and the voice says the sound they mark, so they are never reported, on any letter
/// or where no letter precedes them.
///
/// The marks `tokenize_ipa` reads (`ʰ ˭`, a tilde or diaeresis below on a vowel, `ʲ`, `ʷ`, `ʱ` where
/// they apply, `̚` on a stop or affricate, and the combining marks that compose the calibrated
/// vowels `u̠ ʊ̠ ɑ̠ æ̞ u̝`), stress, length, tie bars, spaces and `. , |` are not reported, and neither are
/// whitespace of other kinds and the transcription delimiters `/ [ ]` (`/ɕiɛ/`, `[ɕiɛ]`). `tokenize_ipa` itself is unchanged and still drops these silently,
/// so a caller that takes IPA from a person should show this.
pub fn skipped_ipa(input: &str) -> SkippedIpa {
    let mut g = Gaps::default();
    let mut no_sound = Vec::new();
    for seg in tokenize(input, &mut g) {
        if seg.ipa != "_" && !has_sound(&seg.ipa) {
            add(&mut no_sound, seg.ipa);
        }
    }
    SkippedIpa { unknown: g.unknown, no_sound, ignored_marks: g.marked }
}

/// Every symbol `tokenize_ipa` can emit: the inventory's consonants, the vowel letters and the
/// multi-letter affricates and diphthongs. Not every one has a sound (see [`skipped_ipa`]).
pub fn known_ipa_symbols() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = known().iter().copied().collect();
    v.sort_unstable();
    v
}

fn tokenize(input: &str, gaps: &mut Gaps) -> Vec<Segment> {
    let mut s = nfd(input);
    // Remove tie bars before aliases: ʈ͡ʂ and t͡ʂ must reach the ʈʂ/tʂ aliases and MULTI entries,
    // and t͡ʃ/t͡s/p͡f then become the plain MULTI spellings.
    s = s.replace(['\u{35C}', '\u{361}'], "");
    for (a, b) in ALIASES {
        s = s.replace(a, b);
    }
    for (a, b) in PRECOMPOSED {
        s = s.replace(a, b);
    }
    let s: Vec<char> = s.chars().collect();
    let mut out: Vec<Segment> = Vec::new();
    let mut stress = 0u8;
    let mut i = 0;
    let known = known();
    while i < s.len() {
        let ch = s[i];
        if ch == 'ˈ' || ch == '\'' {
            stress = 1;
            i += 1;
            continue;
        }
        if ch == 'ˌ' {
            stress = 2;
            i += 1;
            continue;
        }
        if ch == ' ' || ch == '.' || ch == '|' || ch == ',' {
            if let Some(last) = out.last_mut() {
                last.word_end = Some(true);
            }
            if ch == ',' || ch == '|' {
                out.push(Segment { ipa: "_".into(), dur: Some(0.16), ..Default::default() });
            }
            i += 1;
            continue;
        }
        // aspiration marks: ʰ aspirated, ˭ unaspirated (the front end's call; see Segment::aspirated)
        if ch == 'ʰ' || ch == '˭' {
            if let Some(last) = out.last_mut() {
                last.aspirated = Some(ch == 'ʰ');
            }
            i += 1;
            continue;
        }
        // palatalization, on a consonant made with a mouth gesture (not a glottal one)
        if ch == 'ʲ' {
            match out.last_mut().filter(|l| l.ipa != "_" && l.word_end != Some(true)) {
                Some(last) => last.palatalized = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // labialization: the lips round and protrude under the sound; applies to consonants and
        // vowels. It is a modifier letter, not a phoneme.
        if ch == LABIALIZED {
            match out.last_mut().filter(|l| l.ipa != "_" && l.word_end != Some(true)) {
                Some(last) => last.labialized = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // X-SAMPA modifier letters after the base sound (ˠ ˤ ˀ ˞ ˡ ⁿ ʼ): each is read as a mark
        if let Some(name) = modifier_name(ch) {
            if let Some(last) = out.last_mut().filter(|l| l.ipa != "_") {
                add_mark(last, name);
            }
            i += 1;
            continue;
        }
        // tone letters and global arrows are accepted as marks (the Chinese tone mode handles its
        // own values before this point)
        if let Some(name) = tone_letter_name(ch) {
            if let Some(last) = out.last_mut().filter(|l| l.ipa != "_") {
                add_mark(last, name);
            }
            i += 1;
            continue;
        }
        // X-SAMPA structure the voice does not say: linking, SAMPROSA brackets, the escape
        if matches!(ch, '‿' | '⟨' | '⟩' | '*' | '<' | '>') {
            i += 1;
            continue;
        }
        // a breathy-voiced release, on a voiced stop or affricate (Hindi bʱ dʱ gʱ)
        if ch == 'ʱ' {
            match out.last_mut().filter(|l| l.ipa != "_" && l.word_end != Some(true)) {
                Some(last) => last.breathy = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        // a vowel mark after the length mark instead of the vowel (ɛː̃)
        if (ch == NASALIZED || ch == BREATHY) && i > 0 && (s[i - 1] == 'ː' || s[i - 1] == ':') {
            match out.last_mut().filter(|l| l.ipa != "_") {
                Some(last) if ch == NASALIZED => last.nasalized = Some(true),
                Some(last) => last.breathy = Some(true),
                None => gaps.ignore(out.last(), ch),
            }
            i += 1;
            continue;
        }
        if ch == 'ˑ' {
            if let Some(last) = out.last_mut() {
                let first = last.ipa.chars().next();
                last.dur = Some(last.dur.unwrap_or(if first.is_some_and(|c| VOWEL_CHARS.contains(c)) { 0.15 } else { 0.09 }) * 1.25);
            }
            i += 1;
            continue;
        }
        if ch == 'ː' || ch == ':' {
            if let Some(last) = out.last_mut() {
                let first = last.ipa.chars().next();
                last.dur = Some(last.dur.unwrap_or(if first.is_some_and(|c| VOWEL_CHARS.contains(c)) { 0.15 } else { 0.09 }) * 1.7);
            }
            i += 1;
            continue;
        }
        // a syllabic or non-syllabic mark with no sound before it to sit on (the start, after a space
        // or a length mark): dropped, as it always was, but not reported either
        if ch == NONSYLLABIC || ch == SYLLABIC {
            i += 1;
            continue;
        }
        let mut tok = String::new();
        for m in MULTI {
            if starts_with_at(&s, i, m) {
                tok = m.to_string();
            }
        }
        if tok.is_empty() {
            tok = ch.to_string();
        }
        i += tok.chars().count();
        // combining diacritics: the tilde and the diaeresis below on a vowel are read, the
        // unreleased mark on a stop is read, and the calibrated vowels' base+mark pairs compose;
        // the rest we do not model
        let marks_from = i;
        let (mut nasalized, mut breathy, mut unreleased) = (false, false, false);
        let mut new_marks: Vec<String> = Vec::new();
        let mut composed: Option<&'static str> = None;
        let mut used_mark: Option<char> = None;
        while i < s.len() && is_combining(s[i]) {
            let mark = s[i];
            if composed.is_none()
                && let Some(&(_, _, key)) = MARKED_VOWELS.iter().find(|(base, m, _)| *base == tok.as_str() && *m == mark)
            {
                composed = Some(key);
                used_mark = Some(mark);
                i += 1;
                continue;
            }
            if mark == SYLLABIC {
                if !new_marks.iter().any(|m| m == "syllabic") {
                    new_marks.push("syllabic".to_string());
                }
                i += 1;
                continue;
            }
            if mark == NONSYLLABIC {
                if !new_marks.iter().any(|m| m == "non_syllabic") {
                    new_marks.push("non_syllabic".to_string());
                }
                i += 1;
                continue;
            }
            if let Some(name) = mark_name(mark) {
                if !new_marks.iter().any(|m| m == name) {
                    new_marks.push(name.to_string());
                }
                i += 1;
                continue;
            }
            nasalized |= mark == NASALIZED;
            breathy |= mark == BREATHY;
            unreleased |= mark == UNRELEASED;
            i += 1;
        }
        if let Some(c) = composed {
            tok = c.to_string();
        }
        if !known.contains(tok.as_str()) {
            // whitespace and the delimiters IPA is written between (/phonemic/, [phonetic]) are structure
            if !tok.chars().all(|c| c.is_whitespace() || matches!(c, '/' | '[' | ']')) {
                add(&mut gaps.unknown, shown(&tok));
            }
            continue;
        }
        let is_v = is_vowel_token(&tok);
        // a no-release mark is a real closure on a stop or affricate; on anything else it is
        // still accepted as a modifier mark instead of being reported
        let unreleased_raw = unreleased;
        let unreleased = unreleased && consonant(&tok).is_some_and(|c| matches!(c.manner, Manner::Stop | Manner::Affricate));
        if unreleased_raw && !unreleased && !new_marks.iter().any(|m| m == "unreleased") {
            new_marks.push("unreleased".to_string());
        }
        // what is left unread: any mark but a tilde or diaeresis below on a vowel, the consumed
        // marked-vowel mark, the read unreleased mark, and the syllabic and non-syllabic marks
        // on any letter (never reported)
        let unread: String = s[marks_from..i]
            .iter()
            .copied()
            .filter(|c| {
                !(*c == NASALIZED || *c == BREATHY)
                    && *c != NONSYLLABIC
                    && *c != SYLLABIC
                    && *c != UNRELEASED
                    && Some(*c) != used_mark
                    && mark_name(*c).is_none()
            })
            .collect();
        if !unread.is_empty() {
            add(&mut gaps.marked, format!("{tok}{unread}"));
        }
        out.push(Segment {
            ipa: tok,
            stress: Some(if is_v { stress } else { 0 }),
            nasalized: nasalized.then_some(true),
            breathy: breathy.then_some(true),
            unreleased: unreleased.then_some(true),
            marks: (!new_marks.is_empty()).then_some(new_marks),
            ..Default::default()
        });
        if is_v {
            stress = 0;
        }
    }
    out
}

fn consonant(ipa: &str) -> Option<&'static PhonemeDef> {
    super::inventory::consonants_all().find(|c| c.ipa == ipa)
}

fn is_vowel_token(tok: &str) -> bool {
    tok.chars().next().is_some_and(|c| VOWEL_CHARS.contains(c)) && !super::inventory::consonant_symbols().contains(&tok)
}

fn starts_with_at(s: &[char], i: usize, m: &str) -> bool {
    m.chars().enumerate().all(|(k, c)| s.get(i + k) == Some(&c))
}

// ---------------------------------------------------------------- NFD
// Canonical decomposition of the code points the tokenizer needs to split (a precomposed vowel
// plus its accent becomes base + combining mark), then canonical ordering. A character the
// inventory already knows as one IPA symbol (`ç`, `ø`, `ð`…) is left alone.

#[derive(Deserialize)]
struct NfcData {
    ccc: Vec<(u32, u32, u8)>,
    decomp: Vec<(u32, Vec<u32>)>,
}

struct NfcTables {
    /// (first, last, rank) ranges, sorted
    ccc: Vec<(u32, u32, u8)>,
    decomp: HashMap<char, Vec<char>>,
}

fn nfc_tables() -> &'static NfcTables {
    static T: OnceLock<NfcTables> = OnceLock::new();
    T.get_or_init(|| {
        let d: NfcData = serde_json::from_str(include_str!("ipaNfc.generated.json")).expect("ipaNfc.generated.json");
        let ch = |u: u32| char::from_u32(u).expect("code point");
        NfcTables {
            ccc: d.ccc,
            decomp: d.decomp.into_iter().map(|(c, v)| (ch(c), v.into_iter().map(ch).collect())).collect(),
        }
    })
}

impl NfcTables {
    /// canonical-ordering rank (0 for a starter)
    fn rank(&self, c: char) -> u8 {
        let u = c as u32;
        match self.ccc.binary_search_by(|&(a, b, _)| if b < u { std::cmp::Ordering::Less } else if a > u { std::cmp::Ordering::Greater } else { std::cmp::Ordering::Equal }) {
            Ok(k) => self.ccc[k].2,
            Err(_) => 0,
        }
    }
}

fn nfd(input: &str) -> String {
    let t = nfc_tables();
    let mut cps: Vec<char> = Vec::with_capacity(input.len());
    for c in input.chars() {
        // A precomposed character that is itself an IPA symbol (ç, ø, ð…) stays one symbol; only
        // letters the inventory does not know are split into base + combining mark.
        if known().contains(c.to_string().as_str()) {
            cps.push(c);
            continue;
        }
        match t.decomp.get(&c) {
            Some(d) => cps.extend(d),
            None => cps.push(c),
        }
    }
    // canonical ordering: each run of non-starters, stably by class
    let mut i = 0;
    while i < cps.len() {
        if t.rank(cps[i]) == 0 {
            i += 1;
            continue;
        }
        let start = i;
        while i < cps.len() && t.rank(cps[i]) != 0 {
            i += 1;
        }
        cps[start..i].sort_by_key(|&c| t.rank(c));
    }
    cps.into_iter().collect()
}
