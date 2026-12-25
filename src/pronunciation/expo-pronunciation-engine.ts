import * as Speech from 'expo-speech';
import type { PronunciationEngine, PronunciationEvents } from './pronunciation-engine';

export class ExpoPronunciationEngine implements PronunciationEngine {
  private generation = 0;
  private onInterrupted?: () => void;

  async speak(text: string, language: string, events: PronunciationEvents): Promise<void> {
    this.onInterrupted?.();
    const request = ++this.generation;
    this.onInterrupted = events.onDone;

    const finish = (callback: () => void) => {
      if (request !== this.generation) return;
      this.onInterrupted = undefined;
      callback();
    };

    try {
      await Speech.stop();
      if (request !== this.generation) return;
      const voices = await Speech.getAvailableVoicesAsync();
      if (request !== this.generation) return;

      // Decks use ISO language codes; system voices use BCP 47 tags such as ja-JP.
      const code = language.toLowerCase();
      const voice = voices.find((item) => item.language.toLowerCase() === code)
        ?? voices.find((item) => item.language.toLowerCase().split('-')[0] === code);
      if (!voice) throw new Error('No voice available for this language');

      Speech.speak(text, {
        language: voice.language,
        voice: voice.identifier,
        onStart: () => { if (request === this.generation) events.onStart(); },
        onDone: () => finish(events.onDone),
        onStopped: () => finish(events.onDone),
        onError: () => finish(events.onError),
      });
    } catch (error) {
      if (request === this.generation) this.onInterrupted = undefined;
      throw error;
    }
  }

  async stop(): Promise<void> {
    this.generation++;
    const notify = this.onInterrupted;
    this.onInterrupted = undefined;
    notify?.();
    await Speech.stop();
  }
}
