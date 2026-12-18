//! A voiced oral stop closes the mouth, but it must still have a voice bar: the supraglottal
//! cavity expands (active expansion here) so the folds keep a transglottal pressure drop. This
//! would fail again if voiced closures fell silent after their first few milliseconds.
use chimera::anatomy::human::{BODY_MALE, BodyMix};
use chimera::phonetics::ipa::tokenize_ipa;
use chimera::phonetics::planner::{PlanOptions, plan_utterance};
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

const FS: f64 = 48000.0;

fn low_rms(x: &[f32], a: f64, b: f64) -> f64 {
    let (i, j) = ((a * FS) as usize, (b * FS) as usize);
    let mut y = 0.0;
    let alpha = 1.0 - (-2.0 * std::f64::consts::PI * 500.0 / FS).exp();
    let (mut sum, mut n) = (0.0, 0.0);
    for &v in &x[i..j] {
        y += alpha * (v as f64 - y);
        sum += y * y;
        n += 1.0;
    }
    20.0 * (sum / n).sqrt().max(1e-12).log10()
}

#[test]
fn voiced_stop_closures_keep_a_voice_bar() {
    for (voiced, voiceless) in [("b", "p"), ("d", "t"), ("g", "k")] {
        for (ipa, want_voice) in [(voiced, true), (voiceless, false)] {
            let plan = plan_utterance(
                &tokenize_ipa(&format!("ˈɑ{ipa}ɑ")),
                &PlanOptions { body: BodyMix::MALE, t0: 0.05, f0: Some(112.0), vowel_transitions: Some(false), ..Default::default() },
            );
            let seg = plan.segments.iter().find(|s| s.ipa == ipa).unwrap_or_else(|| panic!("no {ipa}"));
            let mut v = HumanVoice::new(FS, BODY_MALE, 2);
            v.set_source(&SourcePatch::f0(112.0));
            v.schedule(&plan.gestures);
            let mut out = vec![0.0f32; (FS * (plan.end + 0.3)) as usize];
            let mut voicing = Vec::new();
            for chunk in out.chunks_mut(64) {
                v.render(chunk);
                voicing.push(v.glottis.voicing);
            }
            let at = |t: f64| ((t * FS / 64.0) as usize).min(voicing.len() - 1);
            let late = seg.t0 + 0.45 * (seg.t1 - seg.t0);
            let late_end = seg.t1 - 0.015;
            let peak = voicing[at(late)..=at(late_end)].iter().cloned().fold(0.0, f64::max);
            let low = low_rms(&out, late, late_end);
            println!("{ipa}: late voicing {peak:.2}, low-band {low:.1} dB");
            if want_voice {
                assert!(peak > 0.5, "{ipa}: the voiced closure lost its voicing ({peak:.2})");
                assert!(low > -40.0, "{ipa}: the voice bar is inaudible ({low:.1} dB)");
            } else {
                assert!(peak < 0.2, "{ipa}: the voiceless closure voiced ({peak:.2})");
                assert!(low < -45.0, "{ipa}: the voiceless closure has a voice bar ({low:.1} dB)");
            }
        }
    }
}
