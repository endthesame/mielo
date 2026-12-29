import { exactSpeechMatch, gradeSpeech, type SpeechGrade } from './grader';
import { heardPartIndexes, SpokenPhraseAttempt } from './phrase-progress';
import type { LiveTranscript } from './speech-engine';
import type { SpeechPart } from './speech-language';

export class SpokenAnswerAttempt {
  private readonly phrase: SpokenPhraseAttempt | undefined;
  private confirmedProgress = false;
  private readonly matchesExactly: (text: string) => boolean;

  constructor(
    private readonly parts: readonly SpeechPart[],
    private readonly targets: readonly (string | null)[],
    private readonly language: string,
  ) {
    this.phrase = parts.length > 1 ? new SpokenPhraseAttempt(parts, language) : undefined;
    this.matchesExactly = exactSpeechMatch(targets, language);
  }

  get tracksWords(): boolean {
    return Boolean(this.phrase);
  }

  get hasWordProgress(): boolean {
    return this.confirmedProgress || (this.phrase?.hasProgress ?? false);
  }

  observe(update: LiveTranscript): { confirmed: number[]; grade: SpeechGrade | null } {
    const text = update.confirmedText ?? update.text;
    // TinyASR supplies a complete snapshot. A replacement can retract previous words.
    let confirmed: number[] = [];
    if (this.phrase) {
      confirmed = update.confirmedText === undefined
        ? this.phrase.observe(update)
        : heardPartIndexes(this.parts, text, this.language);
      this.confirmedProgress = confirmed.length > 0;
      if (confirmed.length === this.parts.length) {
        const transcript = update.confirmedText ?? this.phrase.transcript;
        return { confirmed, grade: gradeSpeech([transcript], this.targets, this.language, { allWordsRecognized: true }) };
      }
    }
    return { confirmed, grade: this.matchesExactly(text) ? gradeSpeech([text], this.targets, this.language) : null };
  }

  finish(candidates: readonly string[]): SpeechGrade | null {
    const transcript = this.phrase?.transcript;
    const heard = candidates.length ? candidates : transcript ? [transcript] : [];
    if (!heard.length) return null;
    const confirmed = this.phrase?.finish(heard[0]);
    return gradeSpeech(heard, this.targets, this.language, { allWordsRecognized: confirmed?.length === this.parts.length });
  }
}
