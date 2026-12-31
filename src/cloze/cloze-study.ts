import type { Deck } from '../decks/deck';
import { shuffle } from '../practice/shuffle';
import type { DeckExample } from '../vocabulary/example';
import type { VocabularyItem } from '../vocabulary/vocabulary';
import { prepareCloze, type ClozeMode } from './cloze-round';

type Content = { words: readonly VocabularyItem[]; examples: readonly DeckExample[] };

export function prepareStudyCloze(decks: readonly Deck[], { words, examples }: Content, limit = 20, mode: ClozeMode = 'choice') {
  if (!examples.length || !words.length) return [];
  const decksById = new Map(decks.map((deck) => [deck.id, deck]));
  const wordsById = new Map(words.map((word) => [word.id, word]));
  const groups = new Map<string, { words: VocabularyItem[]; examples: DeckExample[] }>();

  for (const word of words) {
    const language = decksById.get(word.deckId)?.targetLanguage;
    if (!language) continue;
    const group = groups.get(language) ?? { words: [], examples: [] };
    group.words.push(word);
    groups.set(language, group);
  }
  for (const example of examples) {
    const word = wordsById.get(example.wordId);
    const language = word && decksById.get(word.deckId)?.targetLanguage;
    if (language) groups.get(language)?.examples.push(example);
  }
  const questions = [...groups].flatMap(([language, group]) =>
    prepareCloze(group.words, group.examples, language, { limit, mode }).map((question) => ({
      ...question, deckName: decksById.get(wordsById.get(question.wordId)!.deckId)!.name,
    })),
  );
  return shuffle(questions).slice(0, limit);
}

// A temporary fallback must not overwrite the user's saved format.
export function createClozeRound(decks: readonly Deck[], content: Content, mode: ClozeMode, limit = 20) {
  const questions = prepareStudyCloze(decks, content, limit, mode);
  if (mode === 'choice' && !questions.length) {
    return { mode: 'type' as const, fallback: true, questions: prepareStudyCloze(decks, content, limit, 'type') };
  }
  return { mode, fallback: false, questions };
}
