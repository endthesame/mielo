const sampleRate = 16000;
export const maxPhraseSamples = sampleRate * 15;

export class AudioAttempt {
  private chunks: Int16Array<ArrayBuffer>[] = [];
  private samples = 0;
  private firstSpeech = false;
  private silence = 0;
  private noise = 60;
  private inputLevel = 0;
  private speechSamples = 0;

  constructor(private readonly phrase: boolean, private readonly autoStop: boolean) {}

  push(buffer: ArrayBuffer, hasPhraseProgress = false): boolean {
    const samples = new Int16Array(buffer);
    const limit = this.phrase ? maxPhraseSamples : sampleRate * 6;
    const length = Math.min(samples.length, limit - this.samples);
    if (!length) return true;
    const chunk = samples.slice(0, length);
    this.chunks.push(chunk);
    this.samples += length;
    let energy = 0;
    for (const sample of chunk) energy += sample * sample;
    const rms = Math.sqrt(energy / length);
    const threshold = Math.max(140, this.noise * 2.8);
    // Logarithmic display range above the noise floor, independent of grading.
    this.inputLevel = Math.min(1, Math.log10(1 + Math.max(0, rms - threshold) / 100) / 2);
    if (rms > threshold) {
      this.firstSpeech = true;
      this.speechSamples += length;
      this.silence = 0;
    } else {
      this.silence += length;
      if (!this.firstSpeech) this.noise = 0.9 * this.noise + 0.1 * rms;
    }
    const pauseLimit = hasPhraseProgress ? 3 : this.phrase ? 1.3 : 0.8;
    return this.samples >= limit || (this.autoStop && (
      this.firstSpeech ? this.silence >= sampleRate * pauseLimit : this.samples >= sampleRate * 4
    ));
  }

  get lastChunk(): ArrayBuffer {
    return this.chunks[this.chunks.length - 1].buffer;
  }

  get hasSpeech(): boolean {
    return this.speechSamples >= sampleRate * 0.09;
  }

  get level(): number {
    return this.inputLevel;
  }

  pcm(): ArrayBuffer {
    const output = new Int16Array(this.samples);
    let offset = 0;
    for (const chunk of this.chunks) {
      output.set(chunk, offset);
      offset += chunk.length;
    }
    return output.buffer;
  }
}

export function asWave(audio: ArrayBuffer): Uint8Array {
  const output = new Uint8Array(44 + audio.byteLength);
  const view = new DataView(output.buffer);
  view.setUint32(0, 0x52494646); // RIFF
  view.setUint32(4, output.length - 8, true);
  view.setUint32(8, 0x57415645); // WAVE
  view.setUint32(12, 0x666d7420); // fmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461); // data
  view.setUint32(40, audio.byteLength, true);
  output.set(new Uint8Array(audio), 44);
  return output;
}
