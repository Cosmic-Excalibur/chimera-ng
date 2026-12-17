//! Smooth vowel transitions, and the rule that breathy release is an explicit ʱ mark.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};

fn plan(text: &str, vowel_transitions: bool) -> chimera::phonetics::Plan {
    plan_utterance(
        &tokenize_ipa(text),
        &PlanOptions { body: BodyMix::MALE, vowel_transitions: Some(vowel_transitions), ..Default::default() },
    )
}

#[test]
fn vowel_transitions_change_the_ramps() {
    let on = plan("ia", true);
    let off = plan("ia", false);
    let r_in = |p: &chimera::phonetics::Plan| p.gestures.iter().find(|g| g.label_str() == "a").unwrap().ramp_in;
    assert!(r_in(&on) > 0.03, "smooth ramp {}", r_in(&on));
    assert!(r_in(&off) < 0.01, "abrupt ramp {}", r_in(&off));
}

#[test]
fn breathy_release_comes_from_the_mark_not_from_being_voiceless() {
    let plain = plan("pɑ", true);
    let marked = plan("pʱɑ", true);
    assert!(!plain.gestures.iter().any(|g| g.label_str() == "breathy"));
    assert!(marked.gestures.iter().any(|g| g.label_str() == "breathy"));
}

#[test]
fn a_vowel_run_crossfades_through_its_whole_span() {
    use chimera::control::score::activation;
    let p = plan("ai", true);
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

#[test]
fn a_syllable_boundary_stops_vowel_crossfading() {
    let p = plan("ka i", true);
    let a = p.gestures.iter().find(|g| g.label_str() == "a").unwrap();
    let i = p.gestures.iter().find(|g| g.label_str() == "i").unwrap();
    assert!(a.ramp_out <= 0.01, "the first syllable lets go over {}", a.ramp_out);
    assert!(i.ramp_in <= 0.01, "the next syllable comes in over {}", i.ramp_in);
}

#[test]
fn tone_syllables_keep_their_own_vowel_transitions() {
    // 可爱: kɤ214 + aɪ51. The two syllables meet at ɤ | a; the diphthong inside the second
    // syllable still crossfades, but the syllable boundary does not.
    let tp = plan_tone_speech("kɤ214 aɪ51", &ToneOptions { vowel_transitions: Some(true), ..Default::default() });
    let vowel = |label: &str| tp.plan.gestures.iter().filter(|g| g.label_str() == label).last().unwrap();
    let open = vowel("ɤ");
    let a = vowel("a");
    let i = vowel("ɪ");
    assert!(open.ramp_out <= 0.01, "syllable-final ɤ ramps out over {}", open.ramp_out);
    assert!(a.ramp_in <= 0.01, "next syllable's a ramps in over {}", a.ramp_in);
    assert!(a.ramp_out > 0.05, "aɪ inside one syllable still crossfades");
    assert!(i.ramp_in > 0.05, "aɪ inside one syllable still crossfades");
}
