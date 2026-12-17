//! The standard IPA vowel letters that the tokenizer knows must also have a calibrated sound.
use chimera::anatomy::human::{ArticKey, BodyMix, NEUTRAL, rest_tip};
use chimera::phonetics::ipa::skipped_ipa;
use chimera::phonetics::planner::{is_vowel, vowel_artic, vowel_table};
use chimera::phonetics::vowel_data::VOWELS;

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

/// The planner must carry a calibrated vowel tip when the target deliberately puts the tip away
/// from the jaw/tongue-body resting position. ɿ and ʮ (rounded ɿ) are the uncurled apical pair;
/// ʅ/ʯ and the rhotics are curled. This caught ʮ being omitted and ttY being set from ttX.
#[test]
fn planner_carries_explicit_vowel_tips() {
    let t = vowel_table();
    for (name, body) in [("male", BodyMix::MALE), ("female", BodyMix::FEMALE), ("child", BodyMix::CHILD)] {
        for v in VOWELS {
            let a = &t[name][v.ipa].artic;
            let rest = rest_tip(
                a.get(ArticKey::Jaw).unwrap_or(NEUTRAL.jaw),
                a.get(ArticKey::TbX).unwrap_or(NEUTRAL.tb_x),
                a.get(ArticKey::TbY).unwrap_or(NEUTRAL.tb_y),
            );
            let explicit = a.get(ArticKey::TtCurl).unwrap_or(0.0) > 0.05
                || matches!((a.get(ArticKey::TtX), a.get(ArticKey::TtY)), (Some(x), Some(y)) if (x - rest.x).abs() > 0.05 || (y - rest.y).abs() > 0.05);
            if explicit {
                let p = vowel_artic(v.ipa, body).unwrap();
                assert!((p.get(ArticKey::TtX).unwrap() - a.get(ArticKey::TtX).unwrap()).abs() < 1e-9, "{name} {}: tip x", v.ipa);
                assert!((p.get(ArticKey::TtY).unwrap() - a.get(ArticKey::TtY).unwrap()).abs() < 1e-9, "{name} {}: tip y", v.ipa);
            }
        }
    }
    let a = vowel_artic("ʮ", BodyMix::MALE).unwrap();
    let i = vowel_artic("ɿ", BodyMix::MALE).unwrap();
    assert_eq!(a.get(ArticKey::TtX), i.get(ArticKey::TtX));
    assert_eq!(a.get(ArticKey::TtY), i.get(ArticKey::TtY));
    assert!(a.get(ArticKey::TtY).unwrap() > 8.0, "ʮ tip is not raised");
}
