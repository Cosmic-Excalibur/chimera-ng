//! The Speak setting for smooth vowel transitions, and the Wu-style breathy voiced release.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};

fn plan(text: &str, vowel_transitions: bool, breathy_flow: bool) -> chimera::phonetics::Plan {
    plan_utterance(
        &tokenize_ipa(text),
        &PlanOptions { body: BodyMix::MALE, vowel_transitions: Some(vowel_transitions), breathy_flow: Some(breathy_flow), ..Default::default() },
    )
}

#[test]
fn vowel_transitions_change_the_ramps() {
    let on = plan("ia", true, false);
    let off = plan("ia", false, false);
    let r_in = |p: &chimera::phonetics::Plan| p.gestures.iter().find(|g| g.label_str() == "a").unwrap().ramp_in;
    assert!(r_in(&on) > 0.03, "smooth ramp {}", r_in(&on));
    assert!(r_in(&off) < 0.01, "abrupt ramp {}", r_in(&off));
}

#[test]
fn breathy_flow_releases_a_voiceless_stop_breathily() {
    let off = plan("pɑ", true, false);
    let on = plan("pɑ", true, true);
    assert!(!off.gestures.iter().any(|g| g.label_str() == "breathy"));
    assert!(on.gestures.iter().any(|g| g.label_str() == "breathy"));
    // the ordinary aspiration is still there (plain p is aspirated); the breathy release is extra
    assert!(on.gestures.iter().any(|g| g.label_str() == "aspiration"));
}
