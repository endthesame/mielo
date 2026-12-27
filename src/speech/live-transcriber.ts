import { maxPhraseSamples } from './audio-attempt';
import type { LiveTranscript } from './speech-engine';

// Process one request at a time without queuing stale audio chunks.
export class LiveTranscriber {
  private samples = new Int16Array(0);
  private sampleCount = 0;
  private lastSpeechAt: number | null = null;
  private generation = 0;
  private waitingForSpeech = true;
  private lastRunAt = 0;
  private inFlight: Promise<void> | null = null;
  private closed = false;

  constructor(
    private readonly transcribe: (data: ArrayBuffer) => Promise<string>,
    private readonly onText: (transcript: LiveTranscript) => void,
    private readonly onError: (error: unknown) => void,
    private readonly now: () => number = Date.now,
    private readonly trackPhrase = false,
  ) {}

  pushAudio(data: ArrayBuffer): void {
    if (this.closed || data.byteLength === 0 || data.byteLength % 2 !== 0) return;
    const input = new Int16Array(data);
    let sum = 0;
    for (const sample of input) sum += Math.abs(sample);
    const now = this.now();
    const gap = this.trackPhrase ? 650 : 1400;
    if (this.lastSpeechAt !== null && now - this.lastSpeechAt > gap) {
      this.sampleCount = 0;
      this.waitingForSpeech = true;
    }
    if (sum / input.length > 120) {
      if (this.waitingForSpeech) { this.generation++; this.waitingForSpeech = false; }
      this.lastSpeechAt = now;
    }
    // Skip silence because Whisper can hallucinate text from it.
    if (this.waitingForSpeech) return;
    // A phrase snapshot spans the entire speech segment so repeated words stay countable.
    const limit = this.trackPhrase ? maxPhraseSamples : 48000;
    this.append(input, limit);
    if (this.sampleCount < 9600 || this.inFlight || now - this.lastRunAt < 700) return;
    this.lastRunAt = now;
    const snapshot = this.samples.slice(0, this.sampleCount).buffer;
    const generation = this.generation;
    this.inFlight = this.transcribe(snapshot).then((text) => {
      if (!this.closed && (this.trackPhrase || generation === this.generation) && text.trim()) {
        this.onText({ text: text.trim(), segment: generation });
      }
    }).catch((error) => {
      if (!this.closed) this.onError(error);
    }).finally(() => { this.inFlight = null; });
  }

  // Grow only as speech arrives. The decoder owns its snapshot while new audio comes in.
  private append(input: Int16Array, limit: number) {
    const chunk = input.length > limit ? input.subarray(input.length - limit) : input;
    const keep = Math.min(this.sampleCount, limit - chunk.length);
    const needed = keep + chunk.length;
    if (needed > this.samples.length) {
      const capacity = Math.min(limit, Math.max(needed, this.samples.length * 2));
      const next = new Int16Array(capacity);
      next.set(this.samples.subarray(this.sampleCount - keep, this.sampleCount));
      this.samples = next;
    } else if (keep < this.sampleCount) {
      this.samples.copyWithin(0, this.sampleCount - keep, this.sampleCount);
    }
    this.samples.set(chunk, keep);
    this.sampleCount = needed;
  }

  async close(): Promise<void> {
    this.closed = true;
    this.sampleCount = 0;
    this.samples = new Int16Array(0);
    await this.inFlight;
  }
}
