import type { LiveTranscript } from './speech-engine';
import { createSpeechMatcher, normalizeSpeech, speechLanguage, type SpeechPart } from './speech-language';

export function heardPartIndexes(parts: readonly SpeechPart[], transcript: string, tag: string): number[] {
  if (!transcript.trim()) return [];
  const language = speechLanguage(tag);
  const heard = normalizeSpeech(transcript, language);
  const matches = createSpeechMatcher(heard, language);
  const expected = parts.map(({ text }) => normalizeSpeech(text, language));
  const matched = new Set<number>();
  const used: { start: number; end: number }[] = [];

  // Prefer complete spans. A recognized occurrence may only fill one span in the answer.
  const maxSpan = language === 'ko' ? Math.min(expected.length, heard.replace(/ /gu, '').length) : 1;
  for (let size = maxSpan; size >= 1; size--) {
    // Korean can join multiple displayed words into one recognition token.
    for (let start = 0; start + size <= expected.length; start++) {
      const indexes = Array.from({ length: size }, (_, i) => start + i);
      if (indexes.some((index) => matched.has(index))) continue;
      const phrase = expected.slice(start, start + size).join(' ');
      for (const range of matches(phrase)) {
        if (used.some((other) => other.start < range.end && range.start < other.end)) continue;
        used.push(range);
        indexes.forEach((index) => matched.add(index));
        break;
      }
    }
  }
  return [...matched].sort((a, b) => a - b);
}

export class SpokenPhraseAttempt {
  private readonly words: readonly string[];
  private readonly segments = new Map<number, { text: string; evidence: string[]; counts: Map<string, number> }>();
  private readonly total = new Map<string, number>();

  constructor(private readonly parts: readonly SpeechPart[], private readonly language: string) {
    this.words = parts.map(({ text }) => normalizeSpeech(text, speechLanguage(language)));
  }

  get transcript(): string {
    return [...this.segments.values()].map(({ text, evidence }) => evidence.length ? evidence.join(' … ') : text).join(' ');
  }

  get hasProgress(): boolean {
    return this.total.size > 0;
  }

  get confirmed(): number[] {
    const remaining = new Map(this.total);
    return this.words.flatMap((word, index) => {
      const count = remaining.get(word) ?? 0;
      if (!count) return [];
      remaining.set(word, count - 1);
      return [index];
    });
  }

  observe({ text, segment }: LiveTranscript): number[] {
    const snapshot = this.segments.get(segment) ?? { text, evidence: [], counts: new Map<string, number>() };
    const matches = this.matchCounts(text);
    const includesPrevious = [...snapshot.counts].every(([word, count]) => (matches.get(word) ?? 0) >= count);
    let contributed = false;
    for (const [word, count] of matches) {
      // Revisions of the same audio cannot contribute the same occurrence twice.
      const previous = snapshot.counts.get(word) ?? 0;
      if (count <= previous) continue;
      contributed = true;
      snapshot.counts.set(word, count);
      this.total.set(word, (this.total.get(word) ?? 0) + count - previous);
    }
    // Keep earlier excerpts if a later revision drops words already credited.
    snapshot.text = text;
    if (includesPrevious && matches.size) snapshot.evidence = [text];
    else if (contributed) snapshot.evidence.push(text);
    this.segments.set(segment, snapshot);
    return this.confirmed;
  }

  finish(text: string): number[] {
    // The final transcript covers audio already observed live.
    for (const [word, count] of this.matchCounts(text)) {
      this.total.set(word, Math.max(this.total.get(word) ?? 0, count));
    }
    return this.confirmed;
  }

  private matchCounts(text: string): Map<string, number> {
    const counts = new Map<string, number>();
    for (const index of heardPartIndexes(this.parts, text, this.language)) {
      const word = this.words[index];
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
    return counts;
  }
}
