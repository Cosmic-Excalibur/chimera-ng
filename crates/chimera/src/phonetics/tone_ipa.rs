//! Chinese tone-IPA for Speak: IPA syllables with five-level (Chao) tone values, equal-duration
//! slots, syllable groups with a group tone and speed, and a neutral-tone fallback.
//!
//! The input is parsed here (not by `tokenize_ipa`, which has no syllables and does not know tone
//! digits); each syllable's IPA is then tokenized by the normal IPA reader and planned by
//! `plan_utterance` with `tone_speech: true`, so the normal articulatory gestures are unchanged
//! and only F0 is added, as a chain of tone gestures.
//!
//! See `docs/chinese-tone-ipa.md` (in the chimera-ng workspace, not the upstream docs).

use super::inventory::{Manner, Voicing, phoneme};
use super::planner::{PlanOptions, expand, is_vowel, plan_utterance};
use super::{Intonation, Plan, Segment};
use crate::anatomy::human::BodyMix;
use crate::control::score::{ControlKey, Gesture, Targets};
use crate::engine::default_f0;
use crate::math::pow;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Default syllable slot (s).
pub const DEFAULT_SYLLABLE: f64 = 0.30;
/// Default semitones per Chao level.
pub const DEFAULT_TONE_STEP: f64 = 2.5;
/// The mid level: level 3 is the voice's f0.
pub const TONE_CENTER: f64 = 3.0;
/// A neutral-tone syllable's speed relative to a normal one: a little faster, so it is shorter.
pub const DEFAULT_NEUTRAL_SPEED: f64 = 1.2;
/// A last phrase's final consonant is held this long past the phrase: its release lands after the
/// audible tail, so a nasal coda or `k̚` ends without a short vowel or a click.
const LAST_CODA_HOLD: f64 = 0.60;
/// A vowel keeps at least this long when a slot is too short for its consonants (s).
const MIN_VOWEL: f64 = 0.05;
/// A squeezed consonant keeps at least this long (s).
const MIN_CONSONANT: f64 = 0.012;
/// A Chinese onset's longest natural weight (s): a 0.12 fricative plus a full coda leaves too
/// little vowel in a 0.30 s syllable. An explicit length mark still wins.
const ONSET_MAX: f64 = 0.10;
/// A Chinese coda's longest natural weight (s): a full nasal (the inventory's 0.095 for ŋ) would
/// starve the nucleus after a fricative onset and a medial. An explicit length mark still wins.
const CODA_MAX: f64 = 0.06;
/// A checked stop coda (`-p̚ -t̚ -k̚`) is shorter than the general coda cap: the closure is not a
/// full nasal, and the vowel should get the time. The planner's 20 ms unreleased hold follows it.
const CHECKED_CODA: f64 = 0.05;
/// A glottal-stop coda (`iʔ`, `uʔ`, the 入声 of 万户/东路) is a real closure, but 150 ms was too
/// long: keep it close to a checked stop's total (50 ms + the planner's 20 ms hold), not 2.5× it.
const GLOTTAL_CODA: f64 = 0.07;
/// A pre-vocalic glide's transition length (s). `j/w/ɥ` are non-syllabic approximants, not vowels:
/// they must not take a full onset consonant's slot, and they are never rewritten to `i/u/y`.
const MEDIAL_DUR: f64 = 0.035;
/// Mandarin's aspirated stops/affricates aspirate this long (s).
const MANDARIN_VOT: f64 = 0.09;
/// A neutral tone's level after a level/rising/dipping/falling tone (Mandarin's rule).
const NEUTRAL_AFTER_LEVEL: f64 = 2.0;
const NEUTRAL_AFTER_RISING: f64 = 3.0;
const NEUTRAL_AFTER_DIPPING: f64 = 4.0;
const NEUTRAL_AFTER_FALLING: f64 = 1.0;
const NEUTRAL_AT_START: f64 = 3.0;
/// A phrase pause after a full stop (s), and after a comma (s).
const PAUSE_FULL: f64 = 0.30;
const PAUSE_COMMA: f64 = 0.15;
/// Strength of a tone gesture: the note's own pitch gestures are skipped in `tone_speech`.
const TONE_STRENGTH: f64 = 6.0;
/// Ramp before the first and after the last tone point (s).
const FIRST_RAMP: f64 = 0.020;
const LAST_RAMP: f64 = 0.030;

// ---------------------------------------------------------------- options and output

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ToneOptions {
    pub body: BodyMix,
    /// plan time of the first phrase (s)
    pub t0: f64,
    /// level-3 pitch (Hz); None: `default_f0(body)`
    pub f0: Option<f64>,
    /// global speaking-rate multiplier (>1 = faster)
    pub rate: f64,
    /// default syllable slot (s)
    pub syllable_dur: f64,
    /// semitones per Chao level
    pub tone_step: f64,
    /// a voiced span shorter than this still gets a contour, with a warning (s)
    pub min_voiced: f64,
    /// a neutral-tone syllable's speed relative to a normal one (its slot is divided by this)
    pub neutral_speed: f64,
    /// smooth vowel-to-vowel transitions (see `PlanOptions::vowel_transitions`)
    pub vowel_transitions: Option<bool>,
    /// user-defined tone names → levels (in equal time steps); written `[name]` after a syllable
    #[serde(skip_serializing_if = "BTreeMap::is_empty")]
    pub custom_tones: BTreeMap<String, Vec<f64>>,
}

impl Default for ToneOptions {
    fn default() -> Self {
        ToneOptions { body: BodyMix::MALE, t0: 0.0, f0: None, rate: 1.0, syllable_dur: DEFAULT_SYLLABLE, tone_step: DEFAULT_TONE_STEP, min_voiced: 0.02, neutral_speed: DEFAULT_NEUTRAL_SPEED, vowel_transitions: None, custom_tones: BTreeMap::new() }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToneSyllableOut {
    /// the syllable's IPA as typed
    pub text: String,
    /// the same IPA (for the UI's tables)
    pub ipa: String,
    /// the syllable's slot in the plan (s)
    pub t0: f64,
    pub t1: f64,
    /// the voiced part inside the slot, where the tone is actually heard
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voiced_t0: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voiced_t1: Option<f64>,
    /// effective local levels (fractional; never rounded for the audio)
    pub tone: Vec<f64>,
    /// a syllable with no written tone, read as a neutral tone
    pub neutral: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group: Option<usize>,
    pub speed: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ToneWarning {
    /// `InvalidTone`, `UnclosedGroup`, `BadSpeed`, `IPA`, ...
    pub kind: String,
    pub message: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TonePlan {
    pub plan: Plan,
    pub syllables: Vec<ToneSyllableOut>,
    pub warnings: Vec<ToneWarning>,
    /// effective local values, e.g. `ʂʅ(5→3) pɑ(3→1)`
    pub transcription: String,
}

// ---------------------------------------------------------------- parsing

#[derive(Clone, Debug)]
struct RawSyllable {
    text: String,
    own: Option<Vec<f64>>,
}

/// A `(...)` node: its children in order and the annotation after its `)`.
#[derive(Clone, Debug, Default)]
struct RawGroupNode {
    children: Vec<RawNode>,
    tone: Option<Vec<f64>>,
    speed: Option<f64>,
}

#[derive(Clone, Debug)]
enum RawNode {
    Syllable(RawSyllable),
    Group(RawGroupNode),
}

#[derive(Clone, Debug)]
struct RawPhrase {
    nodes: Vec<RawNode>,
    pause: f64,
}

impl Default for RawPhrase {
    fn default() -> Self {
        RawPhrase { nodes: Vec::new(), pause: PAUSE_FULL }
    }
}

fn warn(warnings: &mut Vec<ToneWarning>, kind: &str, message: String) {
    warnings.push(ToneWarning { kind: kind.to_string(), message });
}

/// A tone digit (0 is returned so it can be reported; the caller drops it).
fn tone_digit(c: char) -> Option<u8> {
    Some(match c {
        '0'..='9' => c as u8 - b'0',
        '\u{2070}' => 0,
        '\u{00B9}' => 1,
        '\u{00B2}' => 2,
        '\u{00B3}' => 3,
        '\u{2074}'..='\u{2079}' => (c as u32 - 0x2074) as u8 + 4,
        '\u{02E5}' => 5,
        '\u{02E6}' => 4,
        '\u{02E7}' => 3,
        '\u{02E8}' => 2,
        '\u{02E9}' => 1,
        _ => return None,
    })
}

fn is_tone_char(c: char) -> bool {
    tone_digit(c).is_some()
}

fn is_speed_char(c: char) -> bool {
    matches!(c, '*' | '\u{00D7}' | '@')
}

fn is_wrapper(c: char) -> bool {
    matches!(c, ']' | '/')
}

fn is_punct(c: char) -> bool {
    matches!(c, '|' | '.' | '?' | '!' | ';' | '\u{3002}' | '\u{FF1F}' | '\u{FF01}' | '\u{FF1B}' | ',' | '\u{FF0C}' | '\u{3001}')
}

fn pause_for(c: char) -> f64 {
    if matches!(c, ',' | '\u{FF0C}' | '\u{3001}') { PAUSE_COMMA } else { PAUSE_FULL }
}

fn parse_tone_run(s: &[char], mut i: usize, warnings: &mut Vec<ToneWarning>) -> (Vec<f64>, usize) {
    let mut levels = Vec::new();
    while i < s.len() {
        let Some(d) = tone_digit(s[i]) else { break };
        if d == 0 {
            warn(warnings, "InvalidTone", "0 is not a five-level tone value; ignored".into());
        } else {
            levels.push(d as f64);
        }
        i += 1;
    }
    (levels, i)
}

fn parse_speed(s: &[char], mut i: usize, warnings: &mut Vec<ToneWarning>) -> (f64, usize) {
    while i < s.len() && s[i].is_whitespace() {
        i += 1;
    }
    let start = i;
    while i < s.len() && (s[i].is_ascii_digit() || s[i] == '.') {
        i += 1;
    }
    if start == i {
        warn(warnings, "BadSpeed", "a group speed needs a positive number after * / × / @".into());
        return (1.0, i);
    }
    let text: String = s[start..i].iter().collect();
    match text.parse::<f64>() {
        Ok(v) if v.is_finite() && v > 0.0 => (v, i),
        _ => {
            warn(warnings, "BadSpeed", format!("speed {text:?} is not a positive number; using 1.0"));
            (1.0, i)
        }
    }
}

/// An optional `<tone><speed>` annotation after `)` (either order, optional whitespace).
fn group_annotation(s: &[char], mut i: usize, warnings: &mut Vec<ToneWarning>) -> (Option<Vec<f64>>, Option<f64>, usize) {
    let mut tone = None;
    let mut speed = None;
    loop {
        let mut j = i;
        while j < s.len() && s[j].is_whitespace() {
            j += 1;
        }
        if j >= s.len() {
            break;
        }
        if tone.is_none() && is_tone_char(s[j]) {
            let (t, k) = parse_tone_run(s, j, warnings);
            if !t.is_empty() {
                tone = Some(t);
            }
            i = k;
            continue;
        }
        if speed.is_none() && is_speed_char(s[j]) {
            let (v, k) = parse_speed(s, j + 1, warnings);
            speed = Some(v);
            i = k;
            continue;
        }
        break;
    }
    (tone, speed, i)
}

fn append_node(phrase: &mut RawPhrase, stack: &mut [RawGroupNode], node: RawNode) {
    if let Some(group) = stack.last_mut() {
        group.children.push(node);
    } else {
        phrase.nodes.push(node);
    }
}

fn finish_syllable(current: &mut String, own: Option<Vec<f64>>, phrase: &mut RawPhrase, stack: &mut [RawGroupNode], warnings: &mut Vec<ToneWarning>) {
    let text = current.trim().to_string();
    current.clear();
    if text.is_empty() {
        if own.is_some() {
            warn(warnings, "ToneWithoutSyllable", "a tone run with no syllable before it".into());
        }
        return;
    }
    append_node(phrase, stack, RawNode::Syllable(RawSyllable { text, own }));
}

/// Close every group still open at a phrase end, appending its children to the parent/root.
fn close_open_groups(phrase: &mut RawPhrase, stack: &mut Vec<RawGroupNode>, kind: &str, message: &str, warnings: &mut Vec<ToneWarning>) {
    while let Some(group) = stack.pop() {
        warn(warnings, kind, message.to_string());
        if !group.children.is_empty() {
            append_node(phrase, &mut stack[..], RawNode::Group(group));
        }
    }
}

fn parse(text: &str, custom: &BTreeMap<String, Vec<f64>>, warnings: &mut Vec<ToneWarning>) -> Vec<RawPhrase> {
    let s: Vec<char> = text.chars().collect();
    let mut phrases = Vec::new();
    let mut phrase = RawPhrase::default();
    let mut current = String::new();
    // the open groups, outermost first; a syllable goes into the innermost one
    let mut stack: Vec<RawGroupNode> = Vec::new();
    let mut i = 0;
    while i < s.len() {
        let c = s[i];
        if c == '[' {
            // `[name]` is a custom tone after the syllable; `[IPA]` without a matching name stays
            // the optional wrapper it always was.
            if let Some(close) = s[i + 1..].iter().position(|x| *x == ']') {
                let name: String = s[i + 1..i + 1 + close].iter().collect();
                if let Some(levels) = custom.get(&name).filter(|l| !l.is_empty()) {
                    if !current.trim().is_empty() {
                        finish_syllable(&mut current, Some(levels.clone()), &mut phrase, &mut stack, warnings);
                    } else {
                        warn(warnings, "ToneWithoutSyllable", format!("a custom tone [{name}] has no syllable before it"));
                    }
                    i += close + 2;
                    continue;
                }
            }
            i += 1;
            continue;
        }
        if is_wrapper(c) {
            i += 1;
            continue;
        }
        if c == '(' {
            finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
            stack.push(RawGroupNode::default());
            i += 1;
            continue;
        }
        if c == ')' {
            finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
            let Some(mut group) = stack.pop() else {
                warn(warnings, "UnmatchedGroup", "')' without a matching '('".into());
                i += 1;
                continue;
            };
            let (tone, speed, next) = group_annotation(&s, i + 1, warnings);
            i = next;
            group.tone = tone;
            group.speed = speed;
            if group.children.is_empty() {
                if group.tone.is_some() || group.speed.is_some() {
                    warn(warnings, "EmptyGroup", "a group with no syllables has no tone/speed".into());
                }
                continue;
            }
            append_node(&mut phrase, &mut stack, RawNode::Group(group));
            continue;
        }
        if is_tone_char(c) {
            let (levels, next) = parse_tone_run(&s, i, warnings);
            i = next;
            if !current.trim().is_empty() {
                finish_syllable(&mut current, (!levels.is_empty()).then_some(levels), &mut phrase, &mut stack, warnings);
            } else if !levels.is_empty() {
                warn(warnings, "ToneWithoutSyllable", "a tone run with no syllable before it".into());
            }
            continue;
        }
        if is_speed_char(c) {
            finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
            let (_speed, next) = parse_speed(&s, i + 1, warnings);
            i = next;
            warn(warnings, "SpeedWithoutGroup", "speed only applies to a group: write ( ... )*1.2".into());
            continue;
        }
        if c.is_whitespace() {
            finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
            i += 1;
            continue;
        }
        if is_punct(c) {
            finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
            close_open_groups(&mut phrase, &mut stack, "GroupAcrossPunctuation", "a group ends at punctuation; its annotation is dropped", warnings);
            if !phrase.nodes.is_empty() {
                phrase.pause = pause_for(c);
                phrases.push(std::mem::replace(&mut phrase, RawPhrase::default()));
            }
            i += 1;
            continue;
        }
        current.push(c);
        i += 1;
    }
    finish_syllable(&mut current, None, &mut phrase, &mut stack, warnings);
    close_open_groups(&mut phrase, &mut stack, "UnclosedGroup", "a group was not closed before the end", warnings);
    if !phrase.nodes.is_empty() {
        phrases.push(phrase);
    }
    phrases
}

// ---------------------------------------------------------------- syllables

fn is_voiced_seg(seg: &Segment, body: BodyMix) -> bool {
    is_vowel(&seg.ipa, body) || phoneme(&seg.ipa, body).is_some_and(|p| p.voicing == Voicing::Voiced)
}

fn seg_weight(seg: &Segment, body: BodyMix) -> f64 {
    if is_vowel(&seg.ipa, body) {
        seg.dur.unwrap_or(0.18)
    } else {
        seg.dur.unwrap_or_else(|| phoneme(&seg.ipa, body).map(|p| p.dur).unwrap_or(0.08))
    }
}

/// A pre-vocalic medial glide: a non-syllabic approximant, not a vowel.
fn is_medial_glide(ipa: &str) -> bool {
    matches!(ipa, "j" | "w" | "ɥ")
}

/// The IPA of one syllable → segments, with the Chinese-mode aspiration defaults and known
/// diphthongs joined into one nucleus.

fn make_segments(ipa: &str, body: BodyMix, warnings: &mut Vec<ToneWarning>) -> Vec<Segment> {
    let mut segs = super::ipa::tokenize_ipa(ipa);
    if segs.is_empty() {
        warn(warnings, "EmptySyllable", format!("{ipa:?} has no sound"));
        return segs;
    }
    for seg in &mut segs {
        let Some(def) = phoneme(&seg.ipa, body) else { continue };
        if !matches!(def.manner, Manner::Stop | Manner::Affricate) {
            continue;
        }
        if seg.unreleased == Some(true) {
            // no release: no aspiration, whatever the spelling
            seg.aspirated = Some(false);
            seg.vot = None;
        } else {
            // IPA's unmarked voiceless stop/affricate is unaspirated; ʰ asks for the long Mandarin
            // aspiration. Without this the planner's English rule would aspirate every p/t/k.
            if seg.aspirated.is_none() && def.voicing == Voicing::Voiceless {
                seg.aspirated = Some(false);
            }
            if seg.aspirated == Some(true) && seg.vot.is_none() {
                seg.vot = Some(MANDARIN_VOT);
            }
        }
    }
    // A pre-vocalic medial glide is non-syllabic: keep j/w/ɥ as approximants, but give them a
    // short transition rather than an onset consonant's full slot, so the vowel after them has
    // time. Do not rewrite them to i/u/y: that changes the phoneme and invents a syllabic vowel.
    for k in 0..segs.len() {
        if is_medial_glide(&segs[k].ipa)
            && k + 1 < segs.len()
            && is_vowel(&segs[k + 1].ipa, body)
            && segs[k].dur.is_none()
        {
            segs[k].dur = Some(MEDIAL_DUR);
        }
    }
    // a syllable has one nucleus; adjacent vowel letters that form a calibrated diphthong/triphthong
    // are joined so the planner gets one nucleus (ia, ua, u̠ɔ, iaʊ̠, ...)
    let mut runs = 0;
    let mut prev_vowel = false;
    for seg in &segs {
        let v = is_vowel(&seg.ipa, body);
        if v && !prev_vowel {
            runs += 1;
        }
        prev_vowel = v;
    }
    if runs > 1 {
        warn(warnings, "MultipleVowelGroups", format!("{ipa:?} has more than one vowel group; syllables should be separated by spaces"));
    }
    let mut joined: Vec<Segment> = Vec::with_capacity(segs.len());
    let mut i = 0;
    while i < segs.len() {
        if !is_vowel(&segs[i].ipa, body) {
            joined.push(segs[i].clone());
            i += 1;
            continue;
        }
        let start = i;
        let mut run = String::new();
        while i < segs.len() && is_vowel(&segs[i].ipa, body) {
            run.push_str(&segs[i].ipa);
            i += 1;
        }
        if i - start >= 2 && is_vowel(&run, body) {
            let mut one = segs[start].clone();
            one.ipa = run;
            one.dur = None;
            one.nasalized = segs[start..i].iter().any(|s| s.nasalized == Some(true)).then_some(true);
            one.labialized = segs[start..i].iter().any(|s| s.labialized == Some(true)).then_some(true);
            one.breathy = segs[start..i].iter().any(|s| s.breathy == Some(true)).then_some(true);
            one.unreleased = None;
            joined.push(one);
        } else {
            joined.extend(segs[start..i].iter().cloned());
        }
    }
    // Chinese onsets and codas are short: the inventory's full fricative/nasal length would starve
    // the nucleus after an onset + medial + coda (ɕjɑŋ, where ɑ was ~50 ms and inaudible). An
    // explicit length mark (`ː`) still wins.
    if let Some(first_vowel) = joined.iter().position(|s| is_vowel(&s.ipa, body)) {
        for seg in &mut joined[..first_vowel] {
            if seg.dur.is_none() {
                let natural = phoneme(&seg.ipa, body).map_or(ONSET_MAX, |p| p.dur);
                seg.dur = Some(natural.min(ONSET_MAX));
            }
        }
    }
    if let Some(last_vowel) = joined.iter().rposition(|s| is_vowel(&s.ipa, body)) {
        for seg in &mut joined[last_vowel + 1..] {
            if seg.dur.is_none() {
                let natural = phoneme(&seg.ipa, body).map_or(CODA_MAX, |p| p.dur);
                let dur = if seg.ipa == "ʔ" {
                    GLOTTAL_CODA
                } else if seg.unreleased == Some(true) {
                    CHECKED_CODA
                } else {
                    natural.min(CODA_MAX)
                };
                seg.dur = Some(dur);
            }
        }
    }
    joined
}

/// Split `slot` among a syllable's segments: consonants keep their natural lengths when they fit;
/// the vowel gets the rest. A slot too small squeezes the consonants to `slot - MIN_VOWEL` (floored),
/// then lets the syllable overrun rather than crushing the vowel.
fn allocate(segs: &mut [Segment], slot: f64, body: BodyMix) -> f64 {
    if segs.is_empty() {
        return 0.0;
    }
    let vowel: Vec<usize> = (0..segs.len()).filter(|&i| is_vowel(&segs[i].ipa, body)).collect();
    if vowel.is_empty() {
        // no vowel: a syllabic consonant (m, n, ...) or a cluster; fill the slot, giving any slack
        // to the last voiced segment
        let weights: Vec<f64> = segs.iter().map(|s| seg_weight(s, body)).collect();
        let total: f64 = weights.iter().sum();
        let scale = if total > slot && total > 0.0 { slot / total } else { 1.0 };
        let mut sum = 0.0;
        for (seg, w) in segs.iter_mut().zip(&weights) {
            let d = (w * scale).max(MIN_CONSONANT);
            seg.dur = Some(d);
            sum += d;
        }
        if sum < slot {
            let last = (0..segs.len()).rev().find(|&i| is_voiced_seg(&segs[i], body)).unwrap_or(segs.len() - 1);
            if let Some(d) = segs[last].dur {
                segs[last].dur = Some(d + (slot - sum));
                sum = slot;
            }
        }
        return sum;
    }
    let cons: Vec<usize> = (0..segs.len()).filter(|&i| !is_vowel(&segs[i].ipa, body)).collect();
    let cons_total: f64 = cons.iter().map(|&i| seg_weight(&segs[i], body)).sum();
    let room = (slot - MIN_VOWEL).max(0.0);
    let scale = if cons_total > room && cons_total > 0.0 { room / cons_total } else { 1.0 };
    let mut cons_sum = 0.0;
    for &i in &cons {
        let d = (seg_weight(&segs[i], body) * scale).max(MIN_CONSONANT);
        segs[i].dur = Some(d);
        cons_sum += d;
    }
    let vowel_dur = (slot - cons_sum).max(MIN_VOWEL);
    let weights: Vec<f64> = vowel.iter().map(|&i| segs[i].dur.unwrap_or(0.18)).collect();
    let total: f64 = weights.iter().sum();
    for (k, &i) in vowel.iter().enumerate() {
        let d = if total > 0.0 { vowel_dur * weights[k] / total } else { vowel_dur / vowel.len() as f64 };
        segs[i].dur = Some(d);
    }
    cons_sum + vowel_dur
}

/// One phrase after parsing, with segments and durations settled but no plan times yet.
#[derive(Clone, Debug)]
struct SyllablePlan {
    text: String,
    segments: Vec<Segment>,
    own: Option<Vec<f64>>,
    group: Option<usize>,
    speed: f64,
    slot: (f64, f64),
    voiced: Option<(f64, f64)>,
    /// effective local levels for the transcription (slot-time points before the voiced warp)
    levels: Vec<f64>,
    neutral: bool,
}

#[derive(Clone, Debug)]
struct GroupPlan {
    start: usize,
    end: usize,
    tone: Option<Vec<f64>>,
}

#[derive(Clone, Debug)]
struct PhrasePlan {
    syllables: Vec<SyllablePlan>,
    groups: Vec<GroupPlan>,
    pause: f64,
}

/// A syllable after the group tree is flattened: its speed is the product of every group speed
/// around it, and `group` is the outermost group that has a tone (the one that overrides it).
#[derive(Clone, Debug)]
struct FlatSyllable {
    text: String,
    own: Option<Vec<f64>>,
    speed: f64,
    group: Option<usize>,
    neutral: bool,
}

fn flatten_nodes(nodes: &[RawNode], speed: f64, tone_group: Option<usize>, out: &mut Vec<FlatSyllable>, groups: &mut Vec<GroupPlan>) {
    for node in nodes {
        match node {
            RawNode::Syllable(s) => {
                let neutral = s.own.is_none() && tone_group.is_none();
                out.push(FlatSyllable { text: s.text.clone(), own: s.own.clone(), speed, group: tone_group, neutral });
            }
            RawNode::Group(g) => {
                // inner speeds multiply; the outermost group with a tone wins over inner ones
                let child_speed = speed * g.speed.unwrap_or(1.0);
                let mut created = None;
                let child_group = if tone_group.is_some() {
                    tone_group
                } else if let Some(tone) = &g.tone {
                    let id = groups.len();
                    groups.push(GroupPlan { start: out.len(), end: out.len(), tone: Some(tone.clone()) });
                    created = Some(id);
                    Some(id)
                } else {
                    None
                };
                flatten_nodes(&g.children, child_speed, child_group, out, groups);
                if let Some(id) = created {
                    groups[id].end = out.len();
                }
            }
        }
    }
}

fn build_phrase(raw: RawPhrase, o: &ToneOptions, warnings: &mut Vec<ToneWarning>) -> PhrasePlan {
    let mut flat = Vec::new();
    let mut groups = Vec::new();
    flatten_nodes(&raw.nodes, 1.0, None, &mut flat, &mut groups);
    let mut syllables = Vec::with_capacity(flat.len());
    for fs in flat {
        // what the normal IPA reader will not say, per syllable
        for line in super::ipa::skipped_ipa(&fs.text).warnings() {
            warn(warnings, "IPA", line);
        }
        let mut segments = make_segments(&fs.text, o.body, warnings);
        let mut speed = if fs.speed.is_finite() && fs.speed > 0.0 { fs.speed } else { 1.0 };
        if fs.neutral {
            let neutral_speed = if o.neutral_speed.is_finite() && o.neutral_speed > 0.0 { o.neutral_speed } else { DEFAULT_NEUTRAL_SPEED };
            speed *= neutral_speed;
        }
        let slot = if o.syllable_dur.is_finite() && o.syllable_dur > 0.0 { o.syllable_dur / speed } else { DEFAULT_SYLLABLE };
        allocate(&mut segments, slot, o.body);
        // Each Chinese syllable is a separate syllable for vowel transitions: do not crossfade
        // its final vowel into the next syllable's initial vowel.
        if let Some(last) = segments.last_mut() {
            last.word_end = Some(true);
        }
        syllables.push(SyllablePlan {
            text: fs.text,
            segments,
            own: fs.own,
            group: fs.group,
            speed,
            slot: (0.0, 0.0),
            voiced: None,
            levels: Vec::new(),
            neutral: fs.neutral,
        });
    }
    let groups = groups
        .into_iter()
        .map(|g| GroupPlan { start: g.start.min(syllables.len()), end: g.end.min(syllables.len()), tone: g.tone })
        .collect();
    PhrasePlan { syllables, groups, pause: raw.pause }
}

// ---------------------------------------------------------------- tone points

fn planned_count(ipa: &str) -> usize {
    expand(ipa).map_or(1, |p| p.len())
}

fn contour_at(points: &[(f64, f64)], t: f64) -> f64 {
    if points.is_empty() {
        return TONE_CENTER;
    }
    if t <= points[0].0 {
        return points[0].1;
    }
    for pair in points.windows(2) {
        if t <= pair[1].0 {
            let d = pair[1].0 - pair[0].0;
            if d <= 1e-12 {
                return pair[1].1;
            }
            return pair[0].1 + (t - pair[0].0) / d * (pair[1].1 - pair[0].1);
        }
    }
    points[points.len() - 1].1
}

fn own_points(tone: &[f64], slot: (f64, f64)) -> Vec<(f64, f64)> {
    if tone.len() == 1 || slot.1 <= slot.0 {
        return vec![(slot.0, tone[0]), (slot.1, tone[0])];
    }
    let n = tone.len();
    (0..n).map(|j| (slot.0 + (j as f64 / (n - 1) as f64) * (slot.1 - slot.0), tone[j])).collect()
}

/// The group tone's restriction to one syllable: its value at the syllable's slot ends, plus any
/// group breakpoint inside it. The values stay fractional; nothing is rounded.
fn group_points(phrase: &PhrasePlan, gid: usize, index: usize) -> Vec<(f64, f64)> {
    let group = &phrase.groups[gid];
    let Some(tone) = &group.tone else { return Vec::new() };
    let start = phrase.syllables[group.start].slot.0;
    let end = phrase.syllables[group.end - 1].slot.1;
    let points: Vec<(f64, f64)> = if tone.len() == 1 || end <= start {
        vec![(start, tone[0]), (end, tone[0])]
    } else {
        let n = tone.len();
        (0..n).map(|j| (start + (j as f64 / (n - 1) as f64) * (end - start), tone[j])).collect()
    };
    let slot = phrase.syllables[index].slot;
    let mut out = vec![(slot.0, contour_at(&points, slot.0)), (slot.1, contour_at(&points, slot.1))];
    for &(t, level) in &points {
        if t > slot.0 + 1e-9 && t < slot.1 - 1e-9 {
            out.push((t, level));
        }
    }
    // A two-point contour has no breakpoint at its middle, but that middle (e.g. the 3 of a 51 at
    // half the group) is what a listener hears in the middle of a long syllable: pin it, so the
    // contour is not just a cosine ease between the two ends.
    if tone.len() == 2 && end > start {
        let mid = 0.5 * (start + end);
        if mid > slot.0 + 1e-9 && mid < slot.1 - 1e-9 {
            out.push((mid, 0.5 * (tone[0] + tone[1])));
        }
    }
    out.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    out.dedup_by(|a, b| (a.0 - b.0).abs() < 1e-9);
    out
}

/// Mandarin's neutral-tone level from the shape of the preceding tone.
fn neutral_level(points: &[(f64, f64)]) -> f64 {
    if points.is_empty() {
        return NEUTRAL_AT_START;
    }
    let first = points[0].1;
    let last = points[points.len() - 1].1;
    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;
    for &(_, level) in points {
        min = min.min(level);
        max = max.max(level);
    }
    if max - min <= 0.5 {
        NEUTRAL_AFTER_LEVEL
    } else if min <= first - 0.5 && min <= last - 0.5 {
        NEUTRAL_AFTER_DIPPING
    } else if last - first >= 0.5 {
        NEUTRAL_AFTER_RISING
    } else if last - first <= -0.5 {
        NEUTRAL_AFTER_FALLING
    } else {
        NEUTRAL_AFTER_RISING
    }
}

/// Turn a phrase's slot-time points into one F0 gesture per point. Adjacent triangles' ramps are
/// complementary, so the point values are exact and the line between them is a cosine ease.
fn add_tone_gestures(mut points: Vec<(f64, f64)>, f0: f64, tone_step: f64, out: &mut Vec<Gesture>) {
    if points.is_empty() {
        return;
    }
    points.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    let mut merged: Vec<(f64, f64)> = Vec::with_capacity(points.len());
    for (t, level) in points {
        let mut t = t;
        if let Some(last) = merged.last() {
            if (t - last.0).abs() < 5e-4 {
                if (level - last.1).abs() < 1e-9 {
                    continue;
                }
                t = last.0 + 1e-3;
            }
        }
        if !t.is_finite() || !level.is_finite() {
            continue;
        }
        merged.push((t, level));
    }
    if merged.is_empty() {
        return;
    }
    let n = merged.len();
    for i in 0..n {
        let (t, level) = merged[i];
        // The ramps must span the whole interval to the neighbouring point: capped ramps leave a
        // stretch with no tone gesture, where F0 falls back to the voice's own f0 (a level 55 then
        // dips in its middle, especially at a slow Rate). Adjacent cosine ramps sum to 1.
        let ramp_in = if i == 0 { FIRST_RAMP } else { (t - merged[i - 1].0).max(0.002) };
        let ramp_out = if i + 1 == n { LAST_RAMP } else { (merged[i + 1].0 - t).max(0.002) };
        let hz = f0 * pow(2.0, (level - TONE_CENTER) * tone_step / 12.0);
        if !hz.is_finite() || hz <= 0.0 {
            continue;
        }
        out.push(Gesture::new(t, t, ramp_in, ramp_out, TONE_STRENGTH, Targets::default().with(ControlKey::F0, hz)).label("tone"));
    }
}

fn fmt_level(level: f64) -> String {
    // display only: at most two decimals, no integer snapping of a fractional value
    let s = format!("{level:.2}");
    let s = s.trim_end_matches('0').trim_end_matches('.');
    if s.is_empty() { "0".to_string() } else { s.to_string() }
}

fn transcription(phrases: &[PhrasePlan]) -> String {
    phrases
        .iter()
        .map(|p| {
            p.syllables
                .iter()
                .map(|s| {
                    if s.levels.is_empty() {
                        s.text.clone()
                    } else if s.neutral && s.levels.len() == 2 && (s.levels[0] - s.levels[1]).abs() < 1e-9 {
                        format!("{}(neutral {})", s.text, fmt_level(s.levels[0]))
                    } else {
                        format!("{}({})", s.text, s.levels.iter().map(|l| fmt_level(*l)).collect::<Vec<_>>().join("→"))
                    }
                })
                .collect::<Vec<_>>()
                .join(" ")
        })
        .collect::<Vec<_>>()
        .join(" | ")
}

// ---------------------------------------------------------------- planning

/// Parse and plan one text. Allocates; call it off the audio thread.
pub fn plan_tone_speech(text: &str, o: &ToneOptions) -> TonePlan {
    let mut warnings = Vec::new();
    let mut phrases: Vec<PhrasePlan> = parse(text, &o.custom_tones, &mut warnings).into_iter().map(|p| build_phrase(p, o, &mut warnings)).collect();
    let f0 = o.f0.filter(|f| f.is_finite() && *f > 0.0).unwrap_or_else(|| default_f0(o.body));
    let rate = if o.rate.is_finite() && o.rate > 0.0 { o.rate } else { 1.0 };
    let tone_step = if o.tone_step.is_finite() && o.tone_step > 0.0 { o.tone_step } else { DEFAULT_TONE_STEP };
    let mut all = Plan { gestures: Vec::new(), segments: Vec::new(), end: o.t0 };
    let mut t = o.t0;
    let mut output: Vec<ToneSyllableOut> = Vec::new();
    let n_phrases = phrases.len();
    for (pi, phrase) in phrases.iter_mut().enumerate() {
        let flat: Vec<Segment> = phrase.syllables.iter().flat_map(|s| s.segments.iter().cloned()).collect();
        if flat.is_empty() {
            continue;
        }
        // a phrase followed by another holds its coda through the pause and releases exactly at the
        // next phrase's first segment; the last phrase releases past the audible tail
        let coda_hold = if pi + 1 == n_phrases { LAST_CODA_HOLD } else { phrase.pause + 0.06 };
        let mut plan = plan_utterance(
            &flat,
            &PlanOptions {
                body: o.body,
                t0: t,
                rate: Some(rate),
                f0: Some(f0),
                intonation: Some(Intonation::Flat),
                accent: Some(0.0),
                english_speech: false,
                tone_speech: true,
                final_coda_hold: Some(coda_hold),
                final_phrase: pi + 1 == n_phrases,
                vowel_transitions: o.vowel_transitions,
                ..Default::default()
            },
        );
        // map each syllable's input segments to the planned timeline (diphthongs expand)
        let mut cursor = 0usize;
        for syl in &mut phrase.syllables {
            if syl.segments.is_empty() {
                continue;
            }
            let start_index = cursor;
            let mut voiced_start: Option<f64> = None;
            let mut voiced_end: Option<f64> = None;
            for seg in &syl.segments {
                let n = planned_count(&seg.ipa);
                if cursor + n > plan.segments.len() {
                    break;
                }
                let first = &plan.segments[cursor];
                let last = &plan.segments[cursor + n - 1];
                if is_voiced_seg(seg, o.body) {
                    voiced_start.get_or_insert(first.t0);
                    voiced_end = Some(last.t1);
                }
                cursor += n;
            }
            if cursor <= start_index || cursor > plan.segments.len() {
                continue;
            }
            syl.slot = (plan.segments[start_index].t0, plan.segments[cursor - 1].t1);
            syl.voiced = match (voiced_start, voiced_end) {
                (Some(a), Some(b)) if b > a => Some((a, b)),
                _ => None,
            };
        }
        // resolve explicit/group tones first, then the neutral context
        let n = phrase.syllables.len();
        let mut resolved: Vec<Option<Vec<(f64, f64)>>> = vec![None; n];
        for i in 0..n {
            let syl = &phrase.syllables[i];
            if let Some(gid) = syl.group
                && phrase.groups.get(gid).and_then(|g| g.tone.as_ref()).is_some()
            {
                resolved[i] = Some(group_points(phrase, gid, i));
                continue;
            }
            if let Some(tone) = &syl.own {
                resolved[i] = Some(own_points(tone, syl.slot));
            }
        }
        let mut last_toned: Option<usize> = None;
        for i in 0..n {
            if resolved[i].is_none() {
                let level = last_toned.and_then(|k| resolved[k].as_ref().map(|p| neutral_level(p))).unwrap_or(NEUTRAL_AT_START);
                let slot = phrase.syllables[i].slot;
                resolved[i] = Some(vec![(slot.0, level), (slot.1, level)]);
                phrase.syllables[i].neutral = true;
            } else if phrase.syllables[i].voiced.is_some() {
                last_toned = Some(i);
            }
        }
        // the audible contour: sample points defined on the slot, realised on the voiced span
        let mut points: Vec<(f64, f64)> = Vec::new();
        for i in 0..n {
            let text = phrase.syllables[i].text.clone();
            let (s, e) = phrase.syllables[i].slot;
            let voiced = phrase.syllables[i].voiced;
            let local = resolved[i].clone().unwrap_or_default();
            let mut levels = Vec::new();
            if let Some((v, w)) = voiced {
                if w - v < o.min_voiced {
                    warn(&mut warnings, "ToneTooShort", format!("{text}: voiced part is {:.0} ms", (w - v) * 1000.0));
                }
                if e > s {
                    let mut warped: Vec<(f64, f64)> = Vec::with_capacity(local.len() + 1);
                    for &(slot_t, level) in &local {
                        let u = ((slot_t - s) / (e - s)).clamp(0.0, 1.0);
                        warped.push((v + u * (w - v), level));
                    }
                    // reach the final level before the voice stops, then hold it: the 30 ms F0
                    // smoothing otherwise only arrives at a tone's last point as the vowel ends
                    if let Some(&(last_t, last_level)) = warped.last()
                        && (last_t - w).abs() < 1e-6
                        && w - v > 0.05
                    {
                        let settle = w - 0.025;
                        if warped.len() >= 2 && settle > warped[warped.len() - 2].0 {
                            warped.last_mut().unwrap().0 = settle;
                        }
                        warped.push((w, last_level));
                    }
                    points.extend(warped);
                    levels = local.iter().map(|(_, l)| *l).collect();
                }
            } else {
                warn(&mut warnings, "NoVoicedSpan", format!("{text}: no voiced part to carry the tone"));
            }
            phrase.syllables[i].levels = levels.clone();
            output.push(ToneSyllableOut {
                text: text.clone(),
                ipa: text,
                t0: s,
                t1: e,
                voiced_t0: voiced.map(|x| x.0),
                voiced_t1: voiced.map(|x| x.1),
                tone: levels,
                neutral: phrase.syllables[i].neutral,
                group: phrase.syllables[i].group,
                speed: phrase.syllables[i].speed,
            });
        }
        add_tone_gestures(points, f0, tone_step, &mut plan.gestures);
        all.gestures.extend(plan.gestures);
        all.segments.extend(plan.segments);
        all.end = plan.end;
        t = plan.end + phrase.pause;
    }
    TonePlan { plan: all, syllables: output, warnings, transcription: transcription(&phrases) }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn opts() -> ToneOptions {
        ToneOptions { f0: Some(110.0), ..Default::default() }
    }

    #[test]
    fn tone_digits_and_letters() {
        assert_eq!(tone_digit('5'), Some(5));
        assert_eq!(tone_digit('⁵'), Some(5));
        assert_eq!(tone_digit('˥'), Some(5));
        assert_eq!(tone_digit('˩'), Some(1));
        assert_eq!(tone_digit('0'), Some(0));
        assert_eq!(tone_digit('a'), None);
    }

    #[test]
    fn parses_groups_and_speeds() {
        let plan = plan_tone_speech("(ʂʅ⁵¹ pɑ)⁵¹*1.2", &opts());
        assert_eq!(plan.syllables.len(), 2);
        for s in &plan.syllables {
            assert!((s.t1 - s.t0 - 0.25).abs() < 1e-9, "{s:?}");
        }
        assert!((plan.syllables[0].tone[0] - 5.0).abs() < 1e-9, "{:?}", plan.syllables[0].tone);
        assert!((plan.syllables[0].tone[1] - 3.0).abs() < 1e-9, "{:?}", plan.syllables[0].tone);
        assert!((plan.syllables[1].tone[0] - 3.0).abs() < 1e-9, "{:?}", plan.syllables[1].tone);
        assert!((plan.syllables[1].tone[1] - 1.0).abs() < 1e-9, "{:?}", plan.syllables[1].tone);
    }

    #[test]
    fn nested_groups_compose_the_inner_speed_and_the_outer_tone() {
        // ʂʅ lasts D, pɑ D/2; the outer 51's midpoint (level 3) is 3/4 into ʂʅ
        let plan = plan_tone_speech("(ʂʅ (pɑ)×2)⁵¹", &opts());
        assert_eq!(plan.syllables.len(), 2, "{:?}", plan.warnings);
        let d0 = plan.syllables[0].t1 - plan.syllables[0].t0;
        let d1 = plan.syllables[1].t1 - plan.syllables[1].t0;
        assert!((d0 - 0.30).abs() < 1e-9, "{d0}");
        assert!((d1 - 0.15).abs() < 1e-9, "{d1}");
        let a = &plan.syllables[0].tone;
        assert!((a[0] - 5.0).abs() < 1e-9, "{a:?}");
        assert!(a.iter().any(|x| (x - 3.0).abs() < 1e-9), "{a:?}");
        assert!((a[a.len() - 1] - 7.0 / 3.0).abs() < 1e-9, "{a:?}");
        let b = &plan.syllables[1].tone;
        assert!((b[0] - 7.0 / 3.0).abs() < 1e-9 && (b[1] - 1.0).abs() < 1e-9, "{b:?}");
    }

    #[test]
    fn a_level_tone_has_no_gap_between_its_points() {
        // slow rate: a 55 must stay level; capped ramps used to leave the middle without a tone
        let plan = plan_tone_speech("tʰiɛn⁵⁵", &ToneOptions { f0: Some(110.0), rate: 0.5, ..Default::default() });
        let tones: Vec<&Gesture> = plan.plan.gestures.iter().filter(|g| g.label_str() == "tone").collect();
        assert!(tones.len() >= 2, "{tones:?}");
        for w in tones.windows(2) {
            assert!(w[0].t1 + w[0].ramp_out + 1e-9 >= w[1].t0, "{:?}", (w[0].t1, w[0].ramp_out, w[1].t0));
            assert!(w[1].t0 - w[1].ramp_in - 1e-9 <= w[0].t1, "{:?}", (w[1].t0, w[1].ramp_in, w[0].t1));
        }
        let want = 110.0 * 2f64.powf((5.0 - 3.0) * 2.5 / 12.0);
        assert!(tones.iter().all(|g| (g.targets.get(ControlKey::F0).unwrap() - want).abs() < 1e-9));
    }

    #[test]
    fn a_final_coda_is_held_through_the_breath() {
        // a nasal coda and its velum stay in place while the breath fades: no [ə] after the hum
        let plan = plan_tone_speech("an⁵⁵", &opts());
        let max_end = |label: &str| plan.plan.gestures.iter().filter(|g| g.label_str() == label).map(|g| g.end()).fold(0.0, f64::max);
        assert!(max_end("n") > plan.plan.end + 0.05, "n {} vs {}", max_end("n"), plan.plan.end);
        // the velum seals at the nasal's end; only the mouth stays closed through the hold
        assert!(max_end("velum") < plan.plan.end + 0.05, "velum {} vs {}", max_end("velum"), plan.plan.end);
        // an unreleased stop stays closed too, and never aspirates
        let plan = plan_tone_speech("kɔk̚⁵", &opts());
        let max_end = plan.plan.gestures.iter().filter(|g| g.label_str() == "k").map(|g| g.end()).fold(0.0, f64::max);
        assert!(max_end > plan.plan.end + 0.05, "k {} vs {}", max_end, plan.plan.end);
        // the onset k may have its own (small) release; the coda must not aspirate
        let coda_start = plan.plan.segments.iter().rev().find(|s| s.ipa == "k").expect("coda k").t0;
        assert!(!plan.plan.gestures.iter().any(|g| g.label_str() == "aspiration" && g.t0 >= coda_start - 0.02), "coda aspirated");
    }

    #[test]
    fn nested_speeds_multiply() {
        let plan = plan_tone_speech("((a⁵⁵)×2)×1.5", &opts());
        assert_eq!(plan.syllables.len(), 1);
        assert!((plan.syllables[0].t1 - plan.syllables[0].t0 - 0.10).abs() < 1e-9, "{:?}", plan.syllables[0]);
    }

    #[test]
    fn an_outer_tone_overrides_an_inner_one() {
        let plan = plan_tone_speech("(a (e)51)214", &opts());
        assert_eq!(plan.syllables.len(), 2);
        // the outer 214 covers both; e's inner 51 is ignored
        assert!((plan.syllables[1].tone[1] - 4.0).abs() < 1e-9, "{:?}", plan.syllables[1].tone);
    }

    #[test]
    fn group_tone_53_31_without_rounding() {
        let plan = plan_tone_speech("[(ʂʅ⁵¹ pɑ)⁵¹]", &opts());
        assert!(plan.warnings.iter().all(|w| w.kind != "InvalidTone"), "{:?}", plan.warnings);
        assert_eq!(plan.syllables.len(), 2);
        let a = &plan.syllables[0].tone;
        let b = &plan.syllables[1].tone;
        assert!((a[0] - 5.0).abs() < 1e-9 && (a[1] - 3.0).abs() < 1e-9, "{a:?}");
        assert!((b[0] - 3.0).abs() < 1e-9 && (b[1] - 1.0).abs() < 1e-9, "{b:?}");
    }

    #[test]
    fn a_third_of_a_group_is_fractional() {
        let plan = plan_tone_speech("(a e i)51", &opts());
        assert_eq!(plan.syllables.len(), 3);
        let t = &plan.syllables[1].tone;
        assert!((t[0] - 3.666_666_666_666_666_5).abs() < 1e-9, "{t:?}");
        assert!((t[t.len() - 1] - 2.333_333_333_333_333_5).abs() < 1e-9, "{t:?}");
        // the 51's middle (level 3) falls inside the middle syllable
        assert!(t.iter().any(|x| (x - 3.0).abs() < 1e-9), "{t:?}");
    }

    #[test]
    fn neutral_follows_the_previous_shape() {
        let plan = plan_tone_speech("ma⁵⁵ ma", &opts());
        assert_eq!(plan.syllables.len(), 2);
        assert!(plan.syllables[1].neutral);
        assert!((plan.syllables[1].tone[0] - 2.0).abs() < 1e-9, "{:?}", plan.syllables[1].tone);
        // a neutral syllable is a little shorter by default (neutral_speed 1.2)
        assert!((plan.syllables[1].t1 - plan.syllables[1].t0 - 0.25).abs() < 1e-9);
        let plan = plan_tone_speech("ma²¹⁴ ma", &opts());
        assert!((plan.syllables[1].tone[0] - 4.0).abs() < 1e-9, "{:?}", plan.syllables[1].tone);
    }

    #[test]
    fn marked_vowels_join_into_a_nucleus() {
        let mut w = Vec::new();
        let segs = make_segments("u̠a", BodyMix::MALE, &mut w);
        assert_eq!(segs.len(), 1, "{segs:?}");
        assert_eq!(segs[0].ipa, "u̠a");
    }

    #[test]
    fn a_medial_glide_stays_a_glide_and_leaves_time_for_the_vowel() {
        for text in ["ɕjɑŋ⁵⁵", "ɕjɑn⁵⁵"] {
            let plan = plan_tone_speech(text, &opts());
            let planned: Vec<&str> = plan.plan.segments.iter().map(|s| s.ipa.as_str()).collect();
            assert!(planned.contains(&"j"), "{text}: {planned:?}");
            assert!(!planned.contains(&"i"), "{text}: j was rewritten to a vowel: {planned:?}");
            let j = plan.plan.segments.iter().find(|s| s.ipa == "j").unwrap_or_else(|| panic!("{text}: no j in {planned:?}"));
            assert!(j.t1 - j.t0 < 0.05, "{text}: j {:.3} s, {planned:?}", j.t1 - j.t0);
            let a = plan.plan.segments.iter().find(|s| s.ipa == "ɑ").unwrap_or_else(|| panic!("{text}: no ɑ in {planned:?}"));
            assert!(a.t1 - a.t0 > 0.09, "{text}: ɑ {:.3} s, {planned:?}", a.t1 - a.t0);
        }
    }

    #[test]
    fn a_glottal_coda_is_short_and_leaves_the_vowel_longer() {
        // the 入声 of the east: iʔ is a short vowel + a short glottal closure, not a long closure.
        let plan = plan_tone_speech("iʔ5", &opts());
        let vowel = plan.plan.segments.iter().find(|s| s.ipa == "i").expect("i");
        let glottal = plan.plan.segments.iter().find(|s| s.ipa == "ʔ").expect("ʔ");
        assert!((glottal.t1 - glottal.t0 - GLOTTAL_CODA).abs() < 0.01, "ʔ {:.3} s", glottal.t1 - glottal.t0);
        assert!(vowel.t1 - vowel.t0 > 0.20, "i {:.3} s", vowel.t1 - vowel.t0);
        // a final glottal stop stays closed past the breath; its release is outside the tail
        let plan = plan_tone_speech("ȵiʔ2", &opts());
        let max_end = plan.plan.gestures.iter().filter(|g| g.label_str() == "ʔ").map(|g| g.end()).fold(0.0, f64::max);
        assert!(max_end > plan.plan.end + 0.4, "ʔ {max_end} vs {}", plan.plan.end);
    }

    #[test]
    fn checked_codas_are_short_and_leave_the_vowel_longer() {
        for text in ["ak̚5", "at̚5", "ap̚5"] {
            let plan = plan_tone_speech(text, &opts());
            let coda = plan.plan.segments.iter().find(|s| matches!(s.ipa.as_str(), "k" | "t" | "p")).unwrap_or_else(|| panic!("{text}: no coda"));
            let vowel = plan.plan.segments.iter().find(|s| s.ipa == "a").unwrap_or_else(|| panic!("{text}: no a"));
            assert!((coda.t1 - coda.t0 - CHECKED_CODA).abs() < 0.01, "{text}: coda {:.3} s", coda.t1 - coda.t0);
            assert!(vowel.t1 - vowel.t0 > 0.20, "{text}: a {:.3} s", vowel.t1 - vowel.t0);
        }
        // a nasal coda keeps the old cap and gets its own 60 ms
        let plan = plan_tone_speech("an55", &opts());
        let n = plan.plan.segments.iter().find(|s| s.ipa == "n").expect("n");
        assert!((n.t1 - n.t0 - CODA_MAX).abs() < 0.01, "n {:.3} s", n.t1 - n.t0);
    }

    #[test]
    fn the_alveolo_palatal_nasal_behaves_as_a_nasal() {
        let plan = plan_tone_speech("ȵi⁵⁵", &opts());
        let planned: Vec<&str> = plan.plan.segments.iter().map(|s| s.ipa.as_str()).collect();
        assert!(planned.contains(&"ȵ"), "{planned:?}");
        assert!(plan.plan.gestures.iter().any(|g| g.label_str() == "ȵ"), "no ȵ closure");
        assert!(plan.plan.gestures.iter().any(|g| g.label_str() == "velum"), "no nasal port");
        assert!(!plan.plan.gestures.iter().any(|g| g.label_str() == "aspiration"), "ȵ aspirated");
        // as a coda it is held through the breath like n/ŋ
        let plan = plan_tone_speech("iȵ⁵⁵", &opts());
        let max_end = plan.plan.gestures.iter().filter(|g| g.label_str() == "ȵ").map(|g| g.end()).fold(0.0, f64::max);
        assert!(max_end > plan.plan.end + 0.05, "ȵ {max_end} vs {}", plan.plan.end);
    }

    #[test]
    fn p_is_unaspirated_in_chinese_mode() {
        let mut w = Vec::new();
        let segs = make_segments("pɑ", BodyMix::MALE, &mut w);
        assert_eq!(segs[0].aspirated, Some(false));
        let segs = make_segments("pʰɑ", BodyMix::MALE, &mut w);
        assert_eq!(segs[0].aspirated, Some(true));
        assert_eq!(segs[0].vot, Some(MANDARIN_VOT));
    }

    #[test]
    fn f0_points_hit_the_mapping() {
        let plan = plan_tone_speech("ma⁵⁵", &opts());
        let f0s: Vec<f64> = plan.plan.gestures.iter().filter(|g| g.label_str() == "tone").filter_map(|g| g.targets.get(ControlKey::F0)).collect();
        let want = 110.0 * 2f64.powf((5.0 - 3.0) * 2.5 / 12.0);
        assert!(f0s.iter().any(|f| (f - want).abs() < 1e-9), "{f0s:?}");
    }
}
