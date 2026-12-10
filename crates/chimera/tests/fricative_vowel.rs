//! Suzhou's fricative high vowels [iᶻ]/[yᶻ]: one vowel segment with a narrow laminal constriction,
//! not a plain i followed by a z.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::{skipped_ipa, tokenize_ipa};
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};

#[test]
fn fricative_vowel_is_one_segment() {
    for (ipa, vowel) in [("iᶻ", "i"), ("yᶻ", "y")] {
        let segs = tokenize_ipa(ipa);
        assert_eq!(segs.len(), 1, "{ipa}: {segs:?}");
        assert_eq!(segs[0].ipa, vowel, "{ipa}");
        assert_eq!(segs[0].marks.as_deref(), Some(&["fricative_vowel".to_string()][..]), "{ipa}");
        assert!(skipped_ipa(ipa).is_empty(), "{ipa}: {:?}", skipped_ipa(ipa));
    }
}

#[test]
fn chinese_fricative_vowel_has_no_warning() {
    for text in ["iᶻ44", "yᶻ23"] {
        let plan = plan_tone_speech(text, &ToneOptions { body: BodyMix::MALE, ..Default::default() });
        assert!(plan.warnings.is_empty(), "{text}: {:?}", plan.warnings);
        assert!(plan.plan.gestures.iter().any(|g| g.label_str() == "i" || g.label_str() == "y"), "{text}");
    }
}
