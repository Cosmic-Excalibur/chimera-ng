//! [ɻ] is an approximant, not a lateral with a narrow centre. Its old retroflex target left only
//! 0.53 cm² of central channel (ɹ has 1.09, ɭ 0.33), and its release read as [ɭ].
use chimera::anatomy::human::{BODY_FEMALE, BODY_MALE, HumanBody};
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

const FS: f64 = 48000.0;

fn min_area(body: HumanBody, name: &str, f0: f64, ipa: &str, wanted: &str) -> (f64, f64) {
    let plan = plan_utterance(&tokenize_ipa(ipa), &PlanOptions { body: name.into(), t0: 0.05, f0: Some(f0), ..Default::default() });
    let seg = plan.segments.iter().find(|s| s.ipa == wanted).unwrap();
    let mut v = HumanVoice::new(FS, body, 2);
    v.set_source(&SourcePatch::f0(f0));
    v.schedule(&plan.gestures);
    let mut out = vec![0.0f32; (FS * (plan.end + 0.3)) as usize];
    let mut min = f64::MAX;
    let mut end = f64::MAX;
    for c in out.chunks_mut(64) {
        v.render(c);
        let t = v.clock;
        if t >= seg.t0 && t <= seg.t1 {
            let a = (v.airway.pharynx.first_node()..v.airway.pharynx.first_node() + v.airway.n_ph)
                .chain(v.airway.oral.first_node()..v.airway.oral.first_node() + v.airway.n_or)
                .map(|k| v.airway.net.area[k])
                .fold(f64::MAX, f64::min);
            min = min.min(a);
            if t >= seg.t1 - 0.02 {
                end = end.min(a);
            }
        }
    }
    (min, end)
}

#[test]
fn the_retroflex_approximant_is_not_a_narrow_lateral() {
    for (body, name, f0) in [(BODY_MALE, "male", 112.0), (BODY_FEMALE, "female", 205.0)] {
        let (r, r_end) = min_area(body, name, f0, "ˈɑɻɑ", "ɻ");
        let (l, _) = min_area(body, name, f0, "ˈɑɭɑ", "ɭ");
        println!("{name}: ɻ {r:.3} cm² (last 20 ms {r_end:.3}), ɭ {l:.3} cm²");
        assert!(r > 0.8, "{name}: retroflex approximant leaves only {r:.3} cm²");
        assert!(r > 1.8 * l, "{name}: ɻ {r:.3} is too close to ɭ {l:.3}");
        assert!(r_end > 0.8, "{name}: the end of ɻ narrows to {r_end:.3} cm²");
    }
}
