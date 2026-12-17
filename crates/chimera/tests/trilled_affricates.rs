//! Learn's Trilled affricate row: the release is a trill (or a flap), so it must be driven as
//! strikes, not held as a single trill target.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};

#[test]
fn trilled_affricates_drive_a_real_trill_release() {
    for ipa in ["tr̥", "dr", "pʙ̥", "bʙ", "t̪r̥", "d̪r", "t̪ʙ̥", "d̪ʙ", "ʡʜ", "ʡʢ"] {
        let plan = plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
        let strikes = plan.gestures.iter().filter(|g| g.label_str() == ipa && g.speed == Some(3.5)).count();
        assert!(strikes >= 2, "{ipa}: expected driven trill strikes, got {strikes}");
    }
}

#[test]
fn a_retroflex_trilled_affricate_has_a_flap_release() {
    let plan = plan_utterance(&tokenize_ipa("ʈɽ̊"), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
    assert!(plan.gestures.iter().any(|g| g.label_str() == "ʈɽ̊" && g.speed == Some(2.8)), "expected the ɽ flap release");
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
