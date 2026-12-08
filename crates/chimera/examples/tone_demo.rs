//! Render the Chinese tone-IPA examples to WAV, for listening while the plan is tuned.
//! `cargo run -p chimera --example tone_demo -- /path/to/out`
use chimera::analysis::pitch::{YinOpts, yin_pitch};
use chimera::anatomy::human::BodyMix;
use chimera::math::js_round;
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

const FS: f64 = 48000.0;

fn write_wav(path: &str, x: &[f32]) -> std::io::Result<()> {
    let data_bytes = (x.len() * 2) as u32;
    let mut b = Vec::with_capacity(44 + data_bytes as usize);
    b.extend_from_slice(b"RIFF");
    b.extend_from_slice(&(36 + data_bytes).to_le_bytes());
    b.extend_from_slice(b"WAVEfmt ");
    b.extend_from_slice(&16u32.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&1u16.to_le_bytes());
    b.extend_from_slice(&(FS as u32).to_le_bytes());
    b.extend_from_slice(&((FS as u32) * 2).to_le_bytes());
    b.extend_from_slice(&2u16.to_le_bytes());
    b.extend_from_slice(&16u16.to_le_bytes());
    b.extend_from_slice(b"data");
    b.extend_from_slice(&data_bytes.to_le_bytes());
    for &s in x {
        let mut v = s as f64;
        if !v.is_finite() {
            v = 0.0;
        }
        v = v.clamp(-1.0, 1.0);
        b.extend_from_slice(&(js_round(v * 32767.0) as i16).to_le_bytes());
    }
    if let Some(dir) = std::path::Path::new(path).parent()
        && !dir.as_os_str().is_empty()
    {
        std::fs::create_dir_all(dir)?;
    }
    std::fs::write(path, b)
}

fn main() {
    let out = std::env::args().nth(1).unwrap_or_else(|| "demos".to_string());
    let cases = [
        ("[ʂʅ⁵¹ pɑ]", 1.0),
        ("[(ʂʅ⁵¹ pɑ)⁵¹]", 1.0),
        ("[ni²¹⁴ xɑʊ²¹⁴]", 1.0),
        ("[ma⁵⁵ ma]", 1.0),
        ("[kɔk̚⁵]", 1.0),
        ("(a e i)51", 1.0),
        ("(ʂʅ⁵¹ pɑ)*1.2", 1.0),
        ("(ʂʅ (pɑ)×2)⁵¹", 1.0),
        ("[an⁵⁵]", 1.0),
        ("[tʂʊŋ⁵⁵]", 1.0),
        ("[tʰiɛn⁵⁵]", 0.5),
        ("[ɕjɑŋ⁵⁵]", 1.0),
        ("[ɕjɑn⁵⁵]", 1.0),
        ("[ȵi⁵⁵]", 1.0),
        ("[iȵ⁵⁵]", 1.0),
    ];
    for (i, (text, rate)) in cases.iter().enumerate() {
        let o = ToneOptions { body: BodyMix::MALE, f0: Some(110.0), rate: *rate, ..Default::default() };
        let p = plan_tone_speech(text, &o);
        println!("{text} -> {}", p.transcription);
        for w in &p.warnings {
            eprintln!("  warning {}: {}", w.kind, w.message);
        }
        let mut v = HumanVoice::new(FS, BodyMix::MALE.body(), 2);
        v.set_source(&SourcePatch::f0(110.0));
        v.schedule(&p.plan.gestures);
        let mut samples = vec![0f32; (FS * (p.plan.end + 0.5)) as usize];
        for block in samples.chunks_mut(128) {
            v.render(block);
        }
        let path = format!("{out}/tone-{i}.wav");
        write_wav(&path, &samples).expect("wav");
        // what a listener actually gets: YIN on 40 ms frames every 20 ms
        let win = (FS * 0.04) as usize;
        let hop = (FS * 0.02) as usize;
        let mut measured = Vec::new();
        for start in (0..samples.len().saturating_sub(win)).step_by(hop) {
            let frame: Vec<f64> = samples[start..start + win].iter().map(|&x| x as f64).collect();
            let p = yin_pitch(&frame, FS, YinOpts { min_f0: Some(60.0), max_f0: Some(400.0), threshold: Some(0.2) });
            if p.f0 > 0.0 {
                measured.push(format!("{:.2}:{:.0}", start as f64 / FS, p.f0));
            }
        }
        println!("  wrote {path}\n  f0 {}", measured.join(" "));
    }
}
