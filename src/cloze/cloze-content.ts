import { listExamplesByDecks, saveAnalyzedBlanks } from '../database/examples-repository';
import { listWordsByDecks } from '../database/vocabulary-repository';
import type { Deck } from '../decks/deck';
import { createFormSession, supportsForms } from '../languages/word-forms';
import type { DeckExample } from '../vocabulary/example';
import { createGapMatcher, splitGap } from './cloze-gap';
import { analyzeBlank, canAnalyze } from './blank';

export async function loadClozeContent(decks: readonly Deck[]) {
  const ids = decks.map(deck => deck.id);
  const [words, examples] = await Promise.all([listWordsByDecks(ids), listExamplesByDecks(ids)]);
  const languages = new Map(decks.map(deck => [deck.id, deck.targetLanguage]));
  if (!examples.length || !decks.some(deck => supportsForms(deck.targetLanguage))) return { words, examples };

  // Upgrade old examples gradually. Keep each round independent of the total dictionary size.
  const byId = new Map(words.map(word => [word.id, word]));
  const session = createFormSession();
  const updates: { previous: DeckExample; next: DeckExample; word: string }[] = [];
  const unavailable = new Set<string>();
  const matchers = new Map<string, ReturnType<typeof createGapMatcher>>();
  const started = Date.now();
  try {
    for (const [index, previous] of examples.entries()) {
      if (updates.length >= 32 || Date.now() - started > 600) break;
      const word = byId.get(previous.wordId);
      const language = word && languages.get(word.deckId);
      if (!word || !language || unavailable.has(language) || !supportsForms(language)) continue;
      if (!matchers.has(language)) matchers.set(language, createGapMatcher(language));
      const matcher = matchers.get(language)!;
      const needsGrammar = previous.gap && !previous.corpus && !previous.grammar && word.text.length <= 256 &&
        (!previous.gapMode || previous.gapMode === 'manual') && previous.text.length <= 1024 &&
        matcher.key(splitGap(previous.text, previous.gap).answer) !== matcher.key(word.text);
      if (!needsGrammar && !canAnalyze(language, word.text, previous, matcher)) continue;
      const blank = await analyzeBlank(session, language, word.text, previous);
      if (!blank) {
        unavailable.add(language);
        continue;
      }
      const next = { ...previous, ...blank };
      examples[index] = next;
      updates.push({ previous, next, word: word.text });
    }
  } finally {
    session.dispose();
  }
  // An optional cache write must never block a study round.
  void saveAnalyzedBlanks(updates).catch(() => console.warn('Could not cache example blanks'));
  return { words, examples };
}
