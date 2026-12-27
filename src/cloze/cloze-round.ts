import { randomOrder, shuffle } from '../practice/shuffle';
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

export function prepareCloze(words: readonly Word[], examples: readonly DeckExample[], language: string,
  { limit = 20, onlyExampleIds }: { limit?: number; onlyExampleIds?: ReadonlySet<string> } = {}) {
  if (words.length < 2 || !examples.length || onlyExampleIds?.size === 0) return [];
  const matcher = createGapMatcher(language);
  const entries = words.map((word) => ({
    word,
    key: matcher.key(word.text),
    translation: matcher.key(word.translation),
    wordCount: wordCount(word.text),
    forms: new Set([word.text, word.reading ?? '', ...word.acceptedAnswers].map(matcher.key).filter(Boolean)),
  }));
  // Reuse shuffled length groups so large decks do not reshuffle the whole word pool per example.
  const entriesByLength = new Map<number, typeof entries>();
  const shuffledEntries = shuffle(entries);
  for (const entry of shuffledEntries) {
    const group = entriesByLength.get(entry.wordCount) ?? [];
    group.push(entry);
    entriesByLength.set(entry.wordCount, group);
  }
  const entriesById = new Map(entries.map((entry) => [entry.word.id, entry]));
  const examplesByWord = new Map<string, DeckExample[]>();
  const round: ClozeQuestion[] = [];

  const formsByGrammar = new Map<string, { key: string; label: string; wordId: string }[]>();
  for (const example of examples) {
    const grammar = example.corpus?.grammar;
    const owner = entriesById.get(example.wordId);
    if (grammar && example.gap && owner && matcher.resolve(example.text, owner.word.text, example.gap)) {
      const label = splitGap(example.text, example.gap).answer;
      const key = matcher.key(label);
      const pool = formsByGrammar.get(grammar) ?? [];
      pool.push({ key, label, wordId: example.wordId });
      formsByGrammar.set(grammar, pool);
    }
    if (onlyExampleIds && !onlyExampleIds.has(example.id)) continue;
    const group = examplesByWord.get(example.wordId) ?? [];
    group.push(example);
    examplesByWord.set(example.wordId, group);
  }

  for (const [wordId, group] of shuffle(examplesByWord)) {
    const entry = entriesById.get(wordId);
    if (!entry) continue;

    for (const example of shuffle(group)) {
      if (example.corpus && !example.gap) continue;
      const gap = matcher.resolve(example.text, entry.word.text, example.gap);
      if (!gap) continue;
      const { before, answer, after } = splitGap(example.text, gap);
      const answerKey = matcher.key(answer);
      const answerWordCount = wordCount(answer);
      const blocked = new Set([...entry.forms, answerKey]);
      const seen = new Set(blocked);
      const similar: Choice[] = [];
      const other: Choice[] = [];
      const grammar = example.corpus?.grammar;
      const forms = grammar ? formsByGrammar.get(grammar) ?? [] : [];
      const visibleContext = grammar ? matcher.key(before + after) : '';
      for (const form of randomOrder(forms)) {
        const candidate = entriesById.get(form.wordId);
        if (!candidate || candidate.translation === entry.translation || seen.has(form.key) || !form.key) continue;
        if ([...candidate.forms].some((value) => blocked.has(value))) continue;
        if (visibleContext.includes(form.key)) continue;
        seen.add(form.key);
        similar.push({ key: form.key, label: form.label });
        if (similar.length >= 3) break;
      }
      if (!grammar) {
        const matchingLength = entriesByLength.get(answerWordCount) ?? [];
        for (const [pool, candidates] of [[similar, matchingLength], [other, shuffledEntries]] as const) {
          const offset = Math.floor(Math.random() * candidates.length);
          for (let index = 0; index < candidates.length && similar.length + other.length < 3; index++) {
            const candidate = candidates[(index + offset) % candidates.length];
            if (pool === other && candidate.wordCount === answerWordCount) continue;
            if (!candidate.key || seen.has(candidate.key) || candidate.translation === entry.translation) continue;
            if ([...candidate.forms].some((form) => blocked.has(form))) continue;
            seen.add(candidate.key);
            pool.push({ key: candidate.key, label: candidate.word.text });
          }
        }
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

    if (round.length >= limit) break;
  }
  return round;
}
