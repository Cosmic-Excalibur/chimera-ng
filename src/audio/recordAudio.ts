/**
 * An audio clip of whatever the speakers are playing. Unlike Sing's `Clip` (video of the face),
 * this records only the engine's mixed audio stream: it is the right thing for Speak, and it
 * doesn't need canvas.captureStream, which is fragile in some browsers.
 */
const TYPES = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"];

function pickType(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  return TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

/** whether this browser can record the audio at all */
export const canRecordAudio = (): boolean => pickType() !== null;

export class AudioClip {
  private rec!: MediaRecorder;
  private chunks: Blob[] = [];
  private type: string;
  /** settles once the recorder has stopped, however it stopped */
  private ended!: Promise<void>;
  private failed = false;

  constructor(audio: MediaStream) {
    this.type = pickType()!;
    this.rec = new MediaRecorder(audio, { mimeType: this.type });
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.onerror = () => (this.failed = true);
    this.ended = new Promise((resolve) => {
      this.rec.onstop = () => resolve();
    });
    this.rec.start(250);
  }

  /** Finish: the clip as a file named `name` (extension added); rejects if nothing was recorded. */
  async stop(name: string): Promise<File> {
    if (this.rec.state !== "inactive") this.rec.stop();
    await this.ended;
    if (this.failed || !this.chunks.length) throw new Error("the recording failed");
    const base = this.type.split(";")[0];
    const ext = base === "audio/mp4" ? "m4a" : base === "audio/ogg" ? "ogg" : "webm";
    return new File(this.chunks, `${name}.${ext}`, { type: base });
  }

  /** Throw it away. */
  cancel(): void {
    if (this.rec.state !== "inactive") this.rec.stop();
  }
}
