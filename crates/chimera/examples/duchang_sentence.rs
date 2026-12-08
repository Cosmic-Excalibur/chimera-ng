//! Render the Duchang (都昌镇 readings + 阳峰 sandhi) sentence to WAV.
//! `cargo run -p chimera --example duchang_sentence -- /path/to/out`
use chimera::anatomy::human::BodyMix;
use chimera::math::js_round;
use chimera::phonetics::tone_ipa::{ToneOptions, plan_tone_speech};
use chimera::voice::human_voice::{HumanVoice, SourcePatch};

const FS: f64 = 48000.0;

/// 渠今朝冇来屋里，我等得半日 (the natural Duchang sentence; `得` is the perfective marker)
const NATURAL: &str = "i42 tɕin42 (tʂau3)*1.2 mau212 lai224 uk̚5 (li5)*1.2, o354 tɛŋ35 tɛk̚5 pɔn435 ȵit̚3";
/// 万户长岭（东路南芗万片）: 22 initials, 44 finals, 8 tones; 入声 is a glottal stop.
const WANHU: &str = "i33 tɕin33 tʂau33 mau213 lai24 uʔ5 li51, o51 tɛŋ51 tɛʔ5 pɔn42 ȵiʔ2";
/// The same sentence with the written `哩` (not the Duchang perfective; kept for comparison)
const WITH_LI: &str = "i42 tɕin42 (tʂau3)*1.2 mau212 lai224 uk̚5 (li5)*1.2, o354 tɛŋ35 li pɔn435 ȵit̚3";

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

fn fade_out(x: &mut [f32]) {
    let n = (FS * 0.01) as usize;
    for i in 0..n.min(x.len()) {
        let g = 1.0 - i as f32 / n as f32;
        let idx = x.len() - 1 - i;
        x[idx] *= g;
    }
}

fn render(text: &str, path: &str, o: &ToneOptions) {
    let p = plan_tone_speech(text, o);
    println!("{text}\n  -> {}", p.transcription);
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
    fade_out(&mut samples);
    write_wav(path, &samples).expect("wav");
    println!("  wrote {path}");
}

fn main() {
    let out = std::env::args().nth(1).unwrap_or_else(|| "demos".to_string());
    let o = ToneOptions { body: BodyMix::MALE, f0: Some(110.0), ..Default::default() };
    render(NATURAL, &format!("{out}/duchang-natural.wav"), &o);
    render(WANHU, &format!("{out}/duchang-wanhu.wav"), &o);
    render(WITH_LI, &format!("{out}/duchang-li.wav"), &o);
}
