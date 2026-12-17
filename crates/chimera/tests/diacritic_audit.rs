use chimera::anatomy::human::{BODY_MALE, BodyMix};
use chimera::control::score::ControlKey;
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

fn gestures(text: &str) -> String {
    let plan = plan_utterance(&tokenize_ipa(text), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
    format!("{:?}", plan.gestures)
}

#[test]
fn every_learn_mark_has_an_effect() {
    let cm = ["ʰ", "ʲ", "ʷ", "ˠ", "ˤ", "̃", "ʱ", "̥", "̬", "̪", "̺", "̻", "̼", "̟", "̠", "̝", "̞", "̤", "̰", "ˀ", "ʼ", "ː", "ˑ", "̚", "̩"];
    let vm = ["̃", "̤", "̰", "̥", "̟", "̠", "̝", "̞", "̘", "̙", "̹", "̜", "̈", "̽", "˞", "̯", "ᶻ"];
    let cb = ["p", "s", "n", "r", "l", "t"];
    let vb = ["a", "i", "u"];
    for m in cm {
        let changed = cb.iter().any(|b| gestures(&format!("{b}{m}")) != gestures(b));
        assert!(changed, "consonant mark {m} never changes any learned consonant");
    }
    for m in vm {
        let changed = vb.iter().any(|b| gestures(&format!("{b}{m}")) != gestures(b));
        assert!(changed, "vowel mark {m} never changes any learned vowel");
    }
    // The ones that do change their base when the mark is meaningful:
    assert!(gestures("a̰") != gestures("a"), "creaky vowel");
    assert!(gestures("n̩") != gestures("n"), "syllabic consonant");
    assert!(gestures("a̯") != gestures("a"), "non-syllabic vowel");
    assert!(gestures("sʰ") != gestures("s"), "aspirated fricative");
    assert!(gestures("p̃") != gestures("p"), "nasalized stop");
    assert!(gestures("nʱ") != gestures("n"), "breathy sonorant");

    // The creaky vowel is a fry gesture, and that gesture really reaches the glottis.
    let plan = plan_utterance(&tokenize_ipa("a̰"), &PlanOptions { body: BodyMix::MALE, ..Default::default() });
    let fry = plan.gestures.iter().find(|g| g.label_str() == "creaky").expect("creaky gesture");
    assert!(fry.targets.has(ControlKey::FRY));
    assert!(fry.targets.get(ControlKey::FRY).unwrap() > 0.5);
    let mut v = HumanVoice::new(48_000.0, BODY_MALE, 2);
    v.set_source(&SourcePatch::f0(110.0));
    v.schedule(&plan.gestures);
    let mut out = vec![0.0f32; 7_200];
    for chunk in out.chunks_mut(128) {
        v.render(chunk);
    }
    assert!(v.glottis.params.fry > 0.3, "the creaky vowel did not reach the glottis: {}", v.glottis.params.fry);
}
