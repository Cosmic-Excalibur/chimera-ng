use chimera::anatomy::human::BodyMix;
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};
use std::collections::BTreeMap;

#[test]
fn a_bracketed_custom_tone_applies_to_the_syllable() {
    let mut custom = BTreeMap::new();
    custom.insert("go".to_string(), vec![5.0, 1.0]);
    let plan = plan_tone_speech("a[go]", &ToneOptions { body: BodyMix::MALE, custom_tones: custom, ..Default::default() });
    assert!(plan.warnings.is_empty(), "{:?}", plan.warnings);
    assert_eq!(plan.syllables[0].tone, vec![5.0, 1.0]);
}

#[test]
fn an_unknown_bracket_group_stays_a_wrapper() {
    let plan = plan_tone_speech("[a]", &ToneOptions { body: BodyMix::MALE, ..Default::default() });
    assert_eq!(plan.syllables.len(), 1);
    assert_eq!(plan.syllables[0].text, "a");
    assert!(plan.warnings.iter().all(|w| w.kind != "ToneWithoutSyllable"));
}

#[test]
fn the_settings_preview_syllable_accepts_a_private_tone_name() {
    let mut custom = BTreeMap::new();
    custom.insert("__preview_tone__".to_string(), vec![5.0, 4.0, 2.0]);
    let plan = plan_tone_speech("ɑ[__preview_tone__]", &ToneOptions { body: BodyMix::MALE, custom_tones: custom, ..Default::default() });
    assert!(plan.warnings.is_empty(), "{:?}", plan.warnings);
    assert_eq!(plan.syllables.len(), 1);
    assert_eq!(plan.syllables[0].tone, vec![5.0, 4.0, 2.0]);
}
