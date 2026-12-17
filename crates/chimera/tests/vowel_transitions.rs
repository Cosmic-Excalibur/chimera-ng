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

#[test]
fn a_vowel_run_crossfades_through_its_whole_span() {
    use chimera::control::score::activation;
    let p = plan("ai", true, false);
    let v: Vec<_> = p.gestures.iter().filter(|g| matches!(g.label_str(), "a" | "i")).collect();
    assert_eq!(v.len(), 2, "two vowels in the diphthong");
    let a = v[0];
    let i = v[1];
    assert!(a.t1 <= i.t0, "the hand-over is between the two vowel centres");
    let mid = (a.t1 + i.t0) / 2.0;
    let wa = activation(a, mid);
    let wi = activation(i, mid);
    assert!(wa > 0.1 && wi > 0.1, "both targets are active mid-transition ({wa}, {wi})");
    assert!((wa + wi - 1.0).abs() < 1e-6, "the two weights sum to one ({wa} + {wi})");
}
