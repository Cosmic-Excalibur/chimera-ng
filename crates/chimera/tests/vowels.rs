//! The standard IPA vowel letters that the tokenizer knows must also have a calibrated sound.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::skipped_ipa;
use chimera::phonetics::planner::is_vowel;

#[test]
fn standard_vowel_table_has_sounds() {
    for v in ["ʏ", "ʉ", "ɘ", "ɵ", "ɜ", "ɞ", "ɶ", "ɚ"] {
        assert!(is_vowel(v, BodyMix::MALE), "{v} has no vowel entry");
        assert!(is_vowel(v, BodyMix::FEMALE), "{v} female");
        assert!(is_vowel(v, BodyMix::CHILD), "{v} child");
        assert!(skipped_ipa(v).is_empty(), "{v}: {:?}", skipped_ipa(v));
    }
}
