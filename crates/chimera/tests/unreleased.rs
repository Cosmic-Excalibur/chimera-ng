//! IPA marks that the Chinese tone mode needs: `̚` (U+031A, no audible release) and the calibrated
//! vowels written with a combining mark (`u̠ ʊ̠ ɑ̠ æ̞ u̝`). The tokenizer reads both; an unreleased
//! stop keeps its closure and has no aspiration gesture.
use chimera::anatomy::human::BodyMix;
use chimera::control::score::ControlKey;
use chimera::phonetics::ipa::{skipped_ipa, tokenize_ipa};
use chimera::phonetics::planner::{PlanOptions, is_vowel, plan_utterance};

#[test]
fn unreleased_is_read_on_a_stop_and_not_reported() {
    let segs = tokenize_ipa("k̚");
    assert_eq!(segs.len(), 1);
    assert_eq!(segs[0].ipa, "k");
    assert_eq!(segs[0].unreleased, Some(true));
    assert!(skipped_ipa("k̚").is_empty(), "{:?}", skipped_ipa("k̚"));
}

#[test]
fn unreleased_on_a_nasal_is_read_as_a_modifier_mark() {
    assert!(skipped_ipa("n̚").is_empty());
    assert_eq!(tokenize_ipa("n̚")[0].unreleased, None);
    assert_eq!(tokenize_ipa("n̚")[0].marks.as_deref(), Some(&["unreleased".to_string()][..]));
}

#[test]
fn calibrated_marked_vowels_are_typeable() {
    for v in ["u̠", "ʊ̠", "ɑ̠", "æ̞", "u̝"] {
        let segs = tokenize_ipa(v);
        assert_eq!(segs.len(), 1, "{v}: {segs:?}");
        assert_eq!(segs[0].ipa, v, "{v}");
        assert!(skipped_ipa(v).is_empty(), "{v}: {:?}", skipped_ipa(v));
        assert!(is_vowel(v, BodyMix::MALE), "{v} has no vowel entry");
    }
    // a devoicing mark on u is read as a modifier, and the English u is unchanged
    assert!(skipped_ipa("u̥").is_empty());
    assert_eq!(tokenize_ipa("u̥")[0].marks.as_deref(), Some(&["devoiced".to_string()][..]));
    assert_eq!(tokenize_ipa("u")[0].ipa, "u");
}

#[test]
fn an_unreleased_stop_has_no_aspiration_and_holds_its_closure() {
    let plan = plan_utterance(&tokenize_ipa("ˈɑk̚"), &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    assert!(!plan.gestures.iter().any(|g| g.label_str() == "aspiration"), "aspiration: {:#?}", plan.gestures.iter().filter(|g| g.label_str() == "aspiration").collect::<Vec<_>>());
    let seg = plan.segments.iter().find(|s| s.ipa == "k").expect("k segment");
    let closure = plan.gestures.iter().find(|g| g.label_str() == "k").expect("k closure");
    assert!(closure.end() > seg.t1 + 0.01, "closure end {} vs segment end {}", closure.end(), seg.t1);
    // and the voice is not opened at the release either
    assert!(plan.gestures.iter().filter(|g| g.label_str() == "unreleased").all(|g| g.targets.get(ControlKey::ABDUCTION).is_some()));
}

#[test]
fn a_released_stop_still_aspirates() {
    // a coda before silence is unaspirated by the planner's default, so use a stop before a vowel
    let plan = plan_utterance(&tokenize_ipa("ˈɑkɑ"), &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    assert!(plan.gestures.iter().any(|g| g.label_str() == "aspiration"));
    assert!(!plan.gestures.iter().any(|g| g.label_str() == "unreleased"));
}
