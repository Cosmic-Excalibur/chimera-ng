//! Affricates are one segment: the retroflex ʈʂ/ɖʐ and their tie-bar forms must not split into a
//! stop + fricative. Their Chinese onset duration must match ts/tɕ/tʃ/pf, not ʈ+ʂ.
use chimera::anatomy::human::BodyMix;
use chimera::phonetics::inventory::{Manner, affricates};
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};

#[test]
fn affricate_spellings_are_one_segment() {
    for (spelling, canonical) in [
        ("ʈʂ", "tʂ"), ("ʈ͡ʂ", "tʂ"), ("tʂ", "tʂ"), ("t͡ʂ", "tʂ"),
        ("ɖʐ", "dʐ"), ("ɖ͡ʐ", "dʐ"), ("dʐ", "dʐ"), ("d͡ʐ", "dʐ"),
        ("tɕ", "tɕ"), ("t͡ɕ", "tɕ"), ("dʑ", "dʑ"),
        ("ts", "ts"), ("t͡s", "ts"), ("dz", "dz"),
        ("tʃ", "tʃ"), ("t͡ʃ", "tʃ"), ("dʒ", "dʒ"),
        ("pf", "pf"), ("p͡f", "pf"),
    ] {
        let segs = tokenize_ipa(&format!("{spelling}ɑ"));
        assert_eq!(segs.len(), 2, "{spelling}: {segs:?}");
        assert_eq!(segs[0].ipa, canonical, "{spelling}: {segs:?}");
    }
}

#[test]
fn chinese_affricate_onsets_have_similar_duration() {
    let opts = || ToneOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() };
    let mut durations = Vec::new();
    for s in ["ʈʂɑ55", "tʂɑ55", "tɕɑ55", "tsɑ55", "tʃɑ55", "pfɑ55"] {
        let plan = plan_tone_speech(s, &opts());
        let consonant = plan.plan.segments.iter().find(|p| p.kind != "vowel" && p.ipa != "_").unwrap_or_else(|| panic!("{s}: no consonant"));
        let vowel = plan.plan.segments.iter().find(|p| p.ipa == "ɑ").unwrap_or_else(|| panic!("{s}: no vowel"));
        durations.push((s, consonant.t1 - consonant.t0));
        assert!(consonant.t1 - consonant.t0 <= 0.11, "{s}: consonant {:.3}", consonant.t1 - consonant.t0);
        assert!(vowel.t1 - vowel.t0 > 0.15, "{s}: vowel {:.3}", vowel.t1 - vowel.t0);
    }
    for (a, da) in &durations {
        for (b, db) in &durations {
            assert!((da - db).abs() < 0.11, "{a} {da:.3} vs {b} {db:.3}");
        }
    }
}

#[test]
fn t_retroflex_is_the_canonical_affricate() {
    let segs = tokenize_ipa("tʂɑ");
    assert_eq!(segs.len(), 2);
    assert_eq!(segs[0].ipa, "tʂ");
}

#[test]
fn every_inventory_affricate_is_one_segment_with_an_affricate_duration() {
    let defs: Vec<_> = affricates().into_iter().filter(|p| p.manner == Manner::Affricate).collect();
    assert!(defs.len() >= 50, "audit every affricate in the inventory: {}", defs.len());
    for p in defs {
        let segs = tokenize_ipa(&format!("{}ɑ", p.ipa));
        assert_eq!(segs.len(), 2, "{}: {segs:?}", p.ipa);
        assert_eq!(segs[0].ipa, p.ipa, "{}: {segs:?}", p.ipa);
        let plan = plan_utterance(&segs, &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
        let c = plan.segments.iter().find(|s| s.ipa == p.ipa).unwrap_or_else(|| panic!("{}: no segment", p.ipa));
        let d = c.t1 - c.t0;
        assert!((0.09..=0.16).contains(&d), "{}: {d:.3} s", p.ipa);
    }
    // The plain stop and fricative are not affricates and may be shorter/longer.
    let t = plan_utterance(&tokenize_ipa("ˈtɑ"), &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(110.0), ..Default::default() });
    let tc = t.segments.iter().find(|s| s.ipa == "t").expect("t");
    assert!(tc.t1 - tc.t0 < 0.10, "t {:.3}", tc.t1 - tc.t0);
}
