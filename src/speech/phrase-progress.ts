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
