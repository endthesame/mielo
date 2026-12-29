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
    if (update.confirmedText !== undefined) {
      // Replacements can retract committed spans. Grade only the final transcript.
      const confirmed = this.phrase ? heardPartIndexes(this.parts, update.confirmedText, this.language) : [];
      this.confirmedProgress = confirmed.length > 0;
      return { confirmed, grade: null };
    }
    const confirmed = this.phrase?.observe(update) ?? [];
    if (this.phrase && confirmed.length === this.parts.length) {
      return { confirmed, grade: gradeSpeech([this.phrase.transcript], this.targets, this.language, { allWordsRecognized: true }) };
    }
    return { confirmed, grade: this.matchesExactly(update.text) ? gradeSpeech([update.text], this.targets, this.language) : null };
  }

  finish(candidates: readonly string[]): SpeechGrade | null {
    const transcript = this.phrase?.transcript;
    const heard = candidates.length ? candidates : transcript ? [transcript] : [];
    if (!heard.length) return null;
    const confirmed = this.phrase?.finish(heard[0]);
    return gradeSpeech(heard, this.targets, this.language, { allWordsRecognized: confirmed?.length === this.parts.length });
  }
}
