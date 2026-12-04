import { shuffle } from '../practice/shuffle';
import type { DeckExample } from '../vocabulary/example';
import type { VocabularyItem } from '../vocabulary/vocabulary';
import { createGapMatcher, splitGap } from './cloze-gap';

type Word = Pick<VocabularyItem, 'id' | 'text' | 'translation' | 'reading' | 'acceptedAnswers'>;
type Choice = { key: string; label: string };
export type ClozeQuestion = {
  exampleId: string;
  wordId: string;
  before: string;
  after: string;
  answer: string;
  answerKey: string;
  translation: string | null;
  options: Choice[];
};

function wordCount(value: string) {
  return value.trim().split(/\s+/u).length;
}

export function prepareCloze(words: readonly Word[], examples: readonly DeckExample[], language: string) {
  if (words.length < 2) return [];
  const matcher = createGapMatcher(language);
  const entries = words.map((word) => ({
    word,
    key: matcher.key(word.text),
    translation: matcher.key(word.translation),
    wordCount: wordCount(word.text),
    forms: new Set([word.text, word.reading ?? '', ...word.acceptedAnswers].map(matcher.key).filter(Boolean)),
  }));
  const entriesById = new Map(entries.map((entry) => [entry.word.id, entry]));
  const examplesByWord = new Map<string, DeckExample[]>();
  const round: ClozeQuestion[] = [];

  for (const example of examples) {
    const group = examplesByWord.get(example.wordId) ?? [];
    group.push(example);
    examplesByWord.set(example.wordId, group);
  }

  for (const [wordId, group] of shuffle(examplesByWord)) {
    const entry = entriesById.get(wordId);
    if (!entry) continue;

    for (const example of shuffle(group)) {
      const gap = matcher.resolve(example.text, entry.word.text, example.gap);
      if (!gap) continue;
      const { before, answer, after } = splitGap(example.text, gap);
      const answerKey = matcher.key(answer);
      const answerWordCount = wordCount(answer);
      const blocked = new Set([...entry.forms, answerKey]);
      const seen = new Set(blocked);
      const similar: Choice[] = [];
      const other: Choice[] = [];
      for (const candidate of shuffle(entries)) {
        if (!candidate.key || seen.has(candidate.key) || candidate.translation === entry.translation) continue;
        if ([...candidate.forms].some((form) => blocked.has(form))) continue;
        seen.add(candidate.key);
        const pool = candidate.wordCount === answerWordCount ? similar : other;
        pool.push({ key: candidate.key, label: candidate.word.text });
      }
      const distractors = [...similar, ...other].slice(0, 3);
      if (!distractors.length) continue;
      round.push({
        exampleId: example.id, wordId, before, answer, after, answerKey,
        translation: example.translation,
        options: shuffle([{ key: answerKey, label: answer }, ...distractors]),
      });
      break;
    }

    if (round.length === 20) break;
  }
  return round;
}
