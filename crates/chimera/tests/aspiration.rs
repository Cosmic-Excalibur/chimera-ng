//! Aspiration is the front end's call: a segment may say whether a voiceless stop or affricate is
//! aspirated (IPA ʰ / ˭). English speech opts into contextual defaults. Singing keeps the flag.
use chimera::anatomy::human::BodyMix;
use chimera::control::score::{ControlKey, Gesture};
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::phonetics::sing::{SongOptions, SungNote, plan_song};
use chimera::phonetics::{Segment, Syllable};

/// The abduction of the first "aspiration" gesture: 0.36 aspirated, none for unaspirated.
fn aspiration(gs: &[Gesture]) -> Option<f64> {
    gs.iter().find(|g| g.label.as_ref().is_some_and(|l| l.as_str() == "aspiration")).and_then(|g| g.targets.get(ControlKey::ABDUCTION))
}

fn say(segs: Vec<Segment>) -> Option<f64> {
    aspiration(&plan_utterance(&segs, &PlanOptions { body: BodyMix::MALE, english_speech: true, ..Default::default() }).gestures)
}

#[test]
fn ipa_marks_set_aspiration() {
    let a: Vec<Option<bool>> = tokenize_ipa("pʰa p˭a pa tɕʰi").into_iter().filter(|s| s.ipa != "a" && s.ipa != "i").map(|s| s.aspirated).collect();
    assert_eq!(a, [Some(true), Some(false), None, Some(true)]);
}

#[test]
fn the_front_end_overrides_the_english_rule() {
    // English's rule: "pa" aspirated, "spa" not
    assert_eq!(say(tokenize_ipa("pa")), Some(0.36));
    assert_eq!(say(tokenize_ipa("spa")), None);
    // said explicitly, either way
    assert_eq!(say(tokenize_ipa("p˭a")), None);
    assert_eq!(say(tokenize_ipa("spʰa")), Some(0.36));
}

#[test]
fn sung_onsets_keep_the_flag() {
    let syl = |aspirated| Syllable { text: "pa".into(), onset: vec![Segment { aspirated, ..Segment::new("p") }], nucleus: Segment::new("a"), coda: vec![], melisma: None, word_end: true, phrase_end: false, ..Default::default() };
    let sing = |aspirated| aspiration(&plan_song(&[SungNote { midi: 57.0, beats: 1.0, syl: syl(aspirated) }], &SongOptions { body: "male".into(), bpm: 90.0, t0: 0.5, vibrato: 0.0, ..Default::default() }).gestures);
    assert_eq!(sing(None), Some(0.36));
    assert_eq!(sing(Some(false)), None);
}

fn aspir_abd_on(ipa: &str, stop_index: usize) -> Option<f64> {
    let plan = plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: BodyMix::MALE, english_speech: true, ..Default::default() });
    plan.gestures.iter().filter(|g| g.label_str() == "aspiration").nth(stop_index).and_then(|g| g.targets.get(ControlKey::ABDUCTION))
}

#[test]
fn english_skips_aspiration_before_unstressed_medial_vowel() {
    // word-initial onset still aspirates (even before an unmarked/unstressed vowel)
    assert_eq!(aspir_abd_on("pa", 0), Some(0.36));
    assert_eq!(aspir_abd_on("aɪ pa", 0), Some(0.36));
    // coda / medial stop before unstressed ʌ: unaspirated, no glottal opening
    assert_eq!(aspir_abd_on("ˈætʌ", 0), None);
    // explicit ʰ on the stressed onset still aspirates
    assert_eq!(aspir_abd_on("ˈætʰʌ", 0), Some(0.36));
    assert_eq!(aspir_abd_on("ˈætʰʌˌtɔn", 0), Some(0.36));
    // before a stressed vowel, English aspirates
    assert_eq!(aspir_abd_on("ˈætˈʌ", 0), Some(0.36));
    // A marked VOT keeps the front end on the original aspiration path.
    let mut segs = tokenize_ipa("ˈætʌ");
    segs[1].vot = Some(0.08);
    assert_eq!(say(segs), Some(0.36));
}

/// The planned nucleus leaves time after the first stop's aspiration ramp and before the
/// next stop starts to close.
#[test]
fn unstressed_vowel_between_stops_keeps_a_nucleus() {
    let plan = plan_utterance(&tokenize_ipa("ˈætʌˌtʰɔn"), &PlanOptions { body: BodyMix::FEMALE, english_speech: true, ..Default::default() });
    let v = plan.segments.iter().find(|s| s.ipa == "ʌ").expect("ʌ");
    let dur = v.t1 - v.t0;
    assert!((dur - 0.1).abs() < 1e-9, "ʌ duration {:.2} ms", 1000.0 * dur);

    let release = v.t0;
    let next_closure = plan.gestures.iter()
        .filter(|g| g.label_str() == "t" && g.t0 > v.t0 && g.t0 < v.t1)
        .map(|g| g.t0)
        .min_by(f64::total_cmp)
        .expect("the second stop closes into the vowel");
    assert!(next_closure - release >= 0.04, "less than 40 ms between the vowel start and the next closure");
}

#[test]
fn english_onsets_respect_s_clusters_and_boundaries() {
    assert_eq!(aspir_abd_on("aˈskɹæ", 0), None);
    assert_eq!(aspir_abd_on("qa", 0), Some(0.36)); // a single IPA stop needs no cluster lookup
    assert_eq!(aspir_abd_on("s pɹa", 0), Some(0.36));
    assert_eq!(aspir_abd_on("ˈæt ˈʌ", 0), None);
    assert_eq!(aspir_abd_on("ˈæt,ˈʌ", 0), None);
    assert_eq!(aspir_abd_on("ˈætɫˈʌ", 0), None); // /tl/ is not an English onset
}

#[test]
fn english_speech_timing_is_opt_in_and_excludes_sung_and_open_ended_plans() {
    let segs = tokenize_ipa("ˈætʌˌtʰɔn");
    let base = PlanOptions { body: BodyMix::FEMALE, ..Default::default() };
    for options in [
        base.clone(),
        PlanOptions { english_speech: true, sung: Some(true), ..base.clone() },
        PlanOptions { english_speech: true, open_end: Some(true), ..base.clone() },
    ] {
        let plan = plan_utterance(&segs, &options);
        let v = &plan.segments[2];
        let dur = v.t1 - v.t0;
        assert!((dur - 0.058_588_56).abs() < 1e-9, "ʌ duration {:.4} ms", 1000.0 * dur);
        assert_eq!(aspiration(&plan.gestures), Some(0.36));
    }
}

#[test]
fn weak_vowel_floor_includes_affricates() {
    let segs = tokenize_ipa("ˈætʃʌˌdʒɔn");
    let options = PlanOptions { body: BodyMix::FEMALE, english_speech: true, ..Default::default() };
    let plan = plan_utterance(&segs, &options);
    let v = &plan.segments[2];
    assert_eq!(v.ipa, "ʌ");
    assert!((v.t1 - v.t0 - 0.1).abs() < 1e-9);
}

#[test]
fn unaspirated_stops_have_no_aspiration_gesture() {
    // p˭ is explicitly unaspirated: no glottal opening, so the VOT is 0
    let plan = plan_utterance(&tokenize_ipa("p˭a"), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
    assert!(!plan.gestures.iter().any(|g| g.label_str() == "aspiration"));
    // the same stop after /s/
    let plan = plan_utterance(&tokenize_ipa("spa"), &PlanOptions { body: BodyMix::MALE, english_speech: true, ..Default::default() });
    assert!(!plan.gestures.iter().any(|g| g.label_str() == "aspiration"));
}
