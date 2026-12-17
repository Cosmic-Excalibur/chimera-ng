//! The Yangzhou and Nanchang "有" vowels, joined from adjacent vowel letters by the Chinese parser.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::skipped_ipa;
use chimera::phonetics::planner::{expand, is_rising, is_vowel};
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};

#[test]
fn yangzhou_and_nanchang_you_expand() {
    // Diphthongs expand to exactly the vowels written, never a substituted offglide.
    assert_eq!(expand("eɪ"), Some(&["e", "ɪ"][..]));
    assert_eq!(expand("oʊ"), Some(&["o", "ʊ"][..]));
    assert_eq!(expand("ie"), Some(&["i", "e"][..]));
    assert_eq!(expand("ʊɔ"), Some(&["ʊ", "ɔ"][..]));
    assert_eq!(expand("ueɪ"), Some(&["u", "e", "ɪ"][..]));
    assert_eq!(expand("u̠eɪ"), Some(&["u̠", "e", "ɪ"][..]));
    assert_eq!(expand("iu"), Some(&["i", "u"][..]));
    assert_eq!(expand("iɤɯ"), Some(&["i", "ɤ", "ɯ"][..]));
    assert!(is_rising("iu") && is_rising("iɤɯ"));
    for v in ["iu", "iɤɯ"] {
        assert!(is_vowel(v, BodyMix::MALE), "{v}");
        assert!(is_vowel(v, BodyMix::FEMALE), "{v}");
        assert!(is_vowel(v, BodyMix::CHILD), "{v}");
        assert!(skipped_ipa(v).is_empty(), "{v}: {:?}", skipped_ipa(v));
    }
}

#[test]
fn a_tone_syllable_with_you_is_planned() {
    for (text, parts) in [("iu213", 2), ("iɤɯ44", 3)] {
        let p = plan_tone_speech(text, &ToneOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
        assert!(p.warnings.is_empty(), "{text}: {:?}", p.warnings);
        assert!(p.plan.segments.len() >= parts, "{text}: {:?}", p.plan.segments);
        assert!(!p.plan.gestures.is_empty(), "{text} has no gestures");
    }
}
