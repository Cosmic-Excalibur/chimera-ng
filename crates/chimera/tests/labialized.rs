//! `ʷ` is labialization: the lips rounded and protruded under a consonant or vowel. It is a
//! modifier letter, not a phoneme, so it must never be reported as "not said"; a lone `ʷ` is a
//! mark with nothing to sit on and is reported as "mark ignored" instead.
use chimera::anatomy::human::{ArticKey, BodyMix};
use chimera::control::score::ControlKey;
use chimera::phonetics::ipa::{skipped_ipa, tokenize_ipa};
use chimera::phonetics::planner::{PlanOptions, plan_utterance};

#[test]
fn labialization_is_read_and_not_reported() {
    let segs = tokenize_ipa("kʷ");
    assert_eq!(segs.len(), 1);
    assert_eq!(segs[0].ipa, "k");
    assert_eq!(segs[0].labialized, Some(true));
    assert!(skipped_ipa("kʷ").is_empty(), "{:?}", skipped_ipa("kʷ"));

    let v = tokenize_ipa("aʷ");
    assert_eq!(v.len(), 1);
    assert_eq!(v[0].ipa, "a");
    assert_eq!(v[0].labialized, Some(true));
    assert!(skipped_ipa("aʷ").is_empty(), "{:?}", skipped_ipa("aʷ"));
}

#[test]
fn a_lone_labialization_is_a_mark_not_an_unknown_symbol() {
    let r = skipped_ipa("ʷ");
    assert!(r.unknown.is_empty(), "{:?}", r);
    assert_eq!(r.ignored_marks, vec!["ʷ".to_string()]);
}

#[test]
fn labialization_rounds_the_lips_on_a_consonant_and_a_vowel() {
    let plan = plan_utterance(&tokenize_ipa("ˈɑkʷɑ"), &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    let g = plan.gestures.iter().find(|g| g.label_str() == "labialized").expect("labialized gesture");
    let prot = g.targets.get(ControlKey::Artic(ArticKey::LipProt)).expect("LipProt");
    let width = g.targets.get(ControlKey::Artic(ArticKey::LipWidth)).expect("LipWidth");
    assert!(prot > 0.8, "LipProt {prot}");
    assert!(width < 0.2, "LipWidth {width}");

    let plan = plan_utterance(&tokenize_ipa("ˈaʷ"), &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    let vowel = plan.gestures.iter().find(|g| g.label_str() == "a").expect("a gesture");
    assert!(vowel.targets.get(ControlKey::Artic(ArticKey::LipProt)).is_some(), "vowel did not get lip rounding");
}
