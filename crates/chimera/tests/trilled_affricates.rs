//! Trilled affricates: their releases are driven as real strikes, and every affricate pair's
//! voiceless/voiced pole agrees with its inventory and planned glottal folds.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::inventory::{phoneme, Voicing};
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};

#[test]
fn trilled_affricates_drive_a_real_trill_release() {
    for ipa in ["tr̥", "dr", "pʙ̥", "bʙ", "t̪r̥", "d̪r", "t̪ʙ̥", "d̪ʙ", "ʈɽ̊", "ɖɽ", "ʡʜ", "ʡʢ"] {
        let plan = plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
        let strikes = plan.gestures.iter().filter(|g| g.label_str() == ipa && g.speed == Some(3.5)).count();
        assert!(strikes >= 2, "{ipa}: expected driven trill strikes, got {strikes}");
    }
}

#[test]
fn affricate_pairs_have_the_right_voicing() {
    // The release letter is often the same for both pair members (r, ʙ, ɽ); the affricate's
    // closure and folds decide the voice. Audit both the inventory and the planned folds.
    let pairs = [
        // sibilant
        ("t̪s̪", "d̪z̪"), ("ts", "dz"), ("tʃ", "dʒ"), ("tɕ", "dʑ"), ("tʂ", "dʐ"),
        // non-sibilant
        ("pɸ", "bβ"), ("pf", "bv"), ("t̪θ", "d̪ð"), ("tɻ̝̊", "dɻ̝"), ("cç", "ɟʝ"),
        ("kx", "gɣ"), ("qχ", "ɢʁ"), ("ʡħ", "ʡʕ"),
        // lateral
        ("tɬ", "dɮ"), ("ʈꞎ", "ɖ𝼅"), ("c𝼆", "ɟʎ̝"), ("k𝼄", "gʟ̝"),
        // trilled
        ("pʙ̥", "bʙ"), ("t̪ʙ̥", "d̪ʙ"), ("t̪r̥", "d̪r"), ("tr̥", "dr"), ("ʈɽ̊", "ɖɽ"), ("ʡʜ", "ʡʢ"),
        // heterorganic
        ("ps", "bz"), ("pʃ", "bʒ"), ("ks", "gz"), ("kʃ", "gʒ"),
    ];
    for (vl, vd) in pairs {
        assert_eq!(phoneme(vl, BodyMix::MALE).unwrap().voicing, Voicing::Voiceless, "{vl}");
        assert_eq!(phoneme(vd, BodyMix::MALE).unwrap().voicing, Voicing::Voiced, "{vd}");
        let voiceless = plan_utterance(&tokenize_ipa(vl), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
        let voiced = plan_utterance(&tokenize_ipa(vd), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
        assert!(voiceless.gestures.iter().any(|g| g.label_str() == "aspiration"), "{vl}: no voiceless fold gesture");
        assert!(voiced.gestures.iter().any(|g| g.label_str() == "voiced affricate"), "{vd}: no voiced fold gesture");
    }
    // Every named voiceless/voiced affricate in the inventory agrees with its pole.
    for p in chimera::phonetics::inventory::affricates() {
        if p.name.starts_with("voiceless") {
            assert_eq!(p.voicing, Voicing::Voiceless, "{}", p.ipa);
        } else if p.name.starts_with("voiced") {
            assert_eq!(p.voicing, Voicing::Voiced, "{}", p.ipa);
        }
    }
}

/// ʜ and ʢ are extra-inventory singles, not only letters inside the epiglottal affricates. They
/// must tokenize and really strike; before, the tokenizer's known set was built from BASE alone,
/// so a standalone ʜ/ʢ disappeared while the affricate release (which looks the symbol up in the
/// whole inventory) trilled.
#[test]
fn standalone_epiglottal_trills_really_strike() {
    for ipa in ["ʜ", "ʢ"] {
        assert_eq!(tokenize_ipa(ipa).len(), 1, "{ipa} was dropped by the tokenizer");
        let plan = plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
        let strikes = plan.gestures.iter().filter(|g| g.label_str() == ipa && g.speed == Some(3.5)).count();
        assert!(strikes >= 2, "{ipa}: expected standalone trill strikes, got {strikes}");
    }
}
