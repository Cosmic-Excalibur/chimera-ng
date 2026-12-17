//! The standard IPA vowel letters that the tokenizer knows must also have a calibrated sound.
use chimera::anatomy::human::{ArticKey, BodyMix};
use chimera::phonetics::ipa::skipped_ipa;
use chimera::phonetics::planner::{is_vowel, vowel_table};

#[test]
fn standard_vowel_table_has_sounds() {
    for v in ["ʏ", "ʉ", "ɘ", "ɵ", "ɜ", "ɞ", "ɶ", "ɚ"] {
        assert!(is_vowel(v, BodyMix::MALE), "{v} has no vowel entry");
        assert!(is_vowel(v, BodyMix::FEMALE), "{v} female");
        assert!(is_vowel(v, BodyMix::CHILD), "{v} child");
        assert!(skipped_ipa(v).is_empty(), "{v}: {:?}", skipped_ipa(v));
    }
}

/// ɚ is the unstressed rhotic vowel and ɝ its stressed counterpart: the IPA symbols encode
/// stress, not a different tongue/lip quality. The engine keeps one shared vowel target.
#[test]
fn rhotic_schwa_shares_the_stressed_rhotic_vowel() {
    let t = vowel_table();
    for (name, body) in [("male", BodyMix::MALE), ("female", BodyMix::FEMALE), ("child", BodyMix::CHILD)] {
        let stressed = &t[name]["ɝ"].artic;
        let schwa = &t[name]["ɚ"].artic;
        for k in ArticKey::ALL {
            if let (Some(a), Some(b)) = (stressed.get(k), schwa.get(k)) {
                let d = (a - b).abs();
                assert!(d < 0.002, "{name}: {k:?} differs by {d}");
            }
        }
        assert!(is_vowel("ɚ", body) && is_vowel("ɝ", body));
    }
}
