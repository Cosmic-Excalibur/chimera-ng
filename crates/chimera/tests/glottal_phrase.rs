//! A glottal stop before a phrase break `|` must not close through the next phrase. The final
//! glottal hold (3600 s, for the end of the utterance) used to apply to every phrase.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};

#[test]
fn glottal_stop_before_pipe_releases_at_the_next_phrase() {
    let plan = plan_tone_speech("aʔ55 | a55", &ToneOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    let glottal = plan.plan.gestures.iter().find(|g| g.label_str() == "ʔ").expect("glottal gesture");
    let next = plan.plan.segments.iter().filter(|s| s.ipa == "a").nth(1).expect("second a");
    // the gesture's 15 ms release ramp begins at the next phrase's onset; it must not hold for
    // the 3600 s final-glottal hold that used to silence the next phrase
    assert!(glottal.end() <= next.t0 + 0.02, "glottal ends {} after next a starts {}", glottal.end(), next.t0);
    assert!(next.t0 - glottal.end() < 0.1, "glottal release {} is far from next a {}", glottal.end(), next.t0);
}

#[test]
fn a_final_glottal_stop_is_still_held_to_the_end() {
    let plan = plan_tone_speech("aʔ55", &ToneOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    let glottal = plan.plan.gestures.iter().find(|g| g.label_str() == "ʔ").expect("glottal gesture");
    assert!(glottal.end() > plan.plan.end + 100.0, "a final glottal should stay closed through the breath");
}
