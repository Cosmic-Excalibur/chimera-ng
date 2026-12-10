//! A voiced and a voiceless stop at the same place must differ in more than duration: the
//! voiceless stop's closure is devoiced while its release has no aspiration (VOT 0).
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};

fn plan(ipa: &str) -> chimera::phonetics::Plan {
    plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: BodyMix::MALE, ..Default::default() })
}

#[test]
fn voiced_and_unaspirated_voiceless_stops_differ() {
    let d = plan("dA");
    let t = plan("t˭A");
    let d_seg = d.segments.iter().find(|s| s.ipa == "d").expect("d");
    let t_seg = t.segments.iter().find(|s| s.ipa == "t").expect("t");
    // the closure voicing is the difference that survives even when the slots come out equal
    // d has no voiceless closure; t does, and it ends before the release
    assert!(!d.gestures.iter().any(|g| g.label_str() == "voiceless closure"));
    let closure = t.gestures.iter().find(|g| g.label_str() == "voiceless closure").expect("voiceless closure");
    assert!(closure.end() <= t_seg.t1 + 1e-9, "closure {} vs release {}", closure.end(), t_seg.t1);
    // and there is no post-release aspiration
    assert!(!t.gestures.iter().any(|g| g.label_str() == "aspiration"));
}

#[test]
fn chinese_ta_still_differs_from_da() {
    use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};
    let opts = || ToneOptions { body: BodyMix::MALE, ..Default::default() };
    let da = plan_tone_speech("dɑ55", &opts());
    let ta = plan_tone_speech("tɑ55", &opts());
    assert!(!da.plan.gestures.iter().any(|g| g.label_str() == "voiceless closure"));
    let closure = ta.plan.gestures.iter().find(|g| g.label_str() == "voiceless closure").expect("t closure");
    let t = ta.plan.segments.iter().find(|s| s.ipa == "t").expect("t");
    assert!(closure.end() <= t.t1 + 1e-9);
    assert!(!ta.plan.gestures.iter().any(|g| g.label_str() == "aspiration"));
}
