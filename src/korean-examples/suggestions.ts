import { searchTokens } from '../languages/korean/tokens';
import { libraryChanged } from '../database/library-changes';
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createGapMatcher } from '../cloze/cloze-gap';
import { countClozeWords } from '../cloze/cloze-round';
import { getDatabase } from '../database/database';
import { examplesRepository } from '../database/examples-repository';
import { vocabularyRepository } from '../database/vocabulary-repository';
import type { Deck } from '../decks/deck';
import { canonicalLanguageTag } from '../languages/translation-preference';
import type { DeckExample } from '../vocabulary/example';
import type { VocabularyItem } from '../vocabulary/vocabulary';
import { withCorpus } from './corpus';
import { tokenizeKorean, unloadKiwi } from '../languages/korean/kiwi-model';
import { matchExact, matchLemmas, normalizeExample, surfaceTerms, type CorpusToken } from '../languages/korean/match';

type Word = Pick<VocabularyItem, 'id' | 'text'>;
export type Suggestion = DeckExample & {
  word: string; corpus: NonNullable<DeckExample['corpus']>; revision: string; sentenceId: number;
};
export type SearchResult = { suggestions: Suggestion[]; unresolved: Word[]; eligible: number };
type Sentence = { id: number; text: string; source: string; tokens: string; translation: string; original: number | null };

const gapMatcher = createGapMatcher('ko');
function corpusLanguage(code: string): 'ru' | 'en' | null {
  const language = canonicalLanguageTag(code)?.split('-')[0];
  return language === 'ru' || language === 'en' ? language : null;
}

export function supportsKoreanExamples(deck: Deck) {
  return process.env.EXPO_OS === 'ios' && ['ko', 'kor'].includes(deck.targetLanguage) && corpusLanguage(deck.translationLanguage) !== null;
}

function textSets(rows: { wordId: string; text: string }[]) {
  const byWord = new Map<string, Set<string>>();
  for (const { wordId, text } of rows) {
    const seen = byWord.get(wordId) ?? new Set<string>();
    seen.add(normalizeExample(text));
    byWord.set(wordId, seen);
  }
  return byWord;
}

async function findCandidate(db: SQLiteDatabase, revision: string, word: Word, language: 'en' | 'ru', seen: Set<string> | undefined, useKiwi: boolean) {
  const query = useKiwi ? searchTokens(await tokenizeKorean(normalizeExample(word.text))) : [];
  const terms = [...new Set(useKiwi ? query.map(({ lemma }) => lemma) : surfaceTerms(word.text))];
  if (!terms.length || terms.length > 32) return null;
  const table = useKiwi ? 'lemma_index' : 'surface_index';
  const [first, ...others] = terms;
  const filters = others.map(() => `AND EXISTS (SELECT 1 FROM ${table} other WHERE other.term = ? AND other.sentence_id = s.id)`).join(' ');
  const sentences = await db.getAllAsync<Sentence>(`
    SELECT s.id, s.text, s.source, s.tokens, s.${language} AS translation, s.${language}_original AS original
    FROM ${table} AS idx JOIN sentences s ON s.id = idx.sentence_id
    WHERE idx.term = ? AND s.${language} IS NOT NULL AND s.${language} <> '' ${filters}
    ORDER BY s.${language}_original DESC, s.word_count, (s.level IS NULL), s.id LIMIT 160
  `, first, ...others);
  let usableExample: Suggestion | null = null;
  for (const sentence of sentences) {
    if (seen?.has(normalizeExample(sentence.text))) continue;
    const tokens = JSON.parse(sentence.tokens) as CorpusToken[];
    const match = useKiwi ? matchLemmas(sentence.text, word.text, tokens, query) : matchExact(sentence.text, word.text, tokens);
    if (!match) continue;
    const suggestion: Suggestion = {
      id: randomUUID(), wordId: word.id, word: word.text, revision, sentenceId: sentence.id, text: sentence.text,
      translation: sentence.translation, gap: match.gap,
      corpus: { source: sentence.source, translationOriginal: sentence.original === null ? null : Boolean(sentence.original),
        highlight: match.highlight, grammar: match.grammar },
    };
    if (match.gap) return suggestion;
    usableExample ??= suggestion;
  }
  return usableExample;
}

export async function searchKoreanExamples(deck: Deck, previous?: SearchResult, onProgress?: (done: number, total: number) => void): Promise<SearchResult> {
  const language = corpusLanguage(deck.translationLanguage);
  if (!language) return { suggestions: [], unresolved: [], eligible: 0 };
  const db = await getDatabase();
  const [words, examples, dismissed] = await Promise.all([
    vocabularyRepository.listByDeck(deck.id),
    examplesRepository.listByDeck(deck.id),
    db.getAllAsync<{ wordId: string; text: string }>(`
      SELECT d.vocabulary_id AS wordId, d.normalized_text AS text FROM dismissed_corpus_examples d
      JOIN vocabulary_items v ON v.id = d.vocabulary_id WHERE v.deck_id = ? AND v.deleted_at IS NULL
    `, deck.id),
  ]);
  const lookup = new Map(words.map((word) => [word.id, word.text]));
  const withExamples = new Set(examples.filter(({ corpus, text, gap, wordId, gapMode }) => corpus || (gapMode !== 'reading' && gapMatcher.resolve(text, lookup.get(wordId) ?? '', gap)))
    .map(({ wordId }) => wordId));
  const pending = (previous?.unresolved ?? words).filter(({ id, text }) => lookup.get(id) === text && !withExamples.has(id));
  const seen = textSets([...examples, ...dismissed]);
  const suggestions = [...(previous?.suggestions ?? [])];
  const unresolved: Word[] = [];
  try {
    await withCorpus(async (corpus, revision) => {
      for (const [index, word] of pending.entries()) {
        const match = await findCandidate(corpus, revision, word, language, seen.get(word.id), previous !== undefined);
        if (match) suggestions.push(match);
        else if (!previous) unresolved.push(word);
        onProgress?.(index + 1, pending.length);
      }
    });
  } finally {
    if (previous) await unloadKiwi().catch((error) => console.warn('Could not unload Kiwi', error));
  }
  return { suggestions, unresolved, eligible: previous?.eligible ?? pending.length };
}

export async function countReadyExamples(deck: Deck, suggestions: Suggestion[]) {
  const words = await vocabularyRepository.listByDeck(deck.id);
  return countClozeWords(words, suggestions, deck.targetLanguage);
}

export async function saveKoreanExamples(deck: Deck, suggestions: Suggestion[]) {
  const db = await getDatabase();
  let added = 0;
  await db.withExclusiveTransactionAsync(async (tx) => {
    const words = await tx.getAllAsync<Word>(`SELECT v.id, v.text FROM vocabulary_items v JOIN decks d ON d.id = v.deck_id
      WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL AND d.translation_language = ? AND d.target_language = ?`,
      deck.id, deck.translationLanguage, deck.targetLanguage);
    const lookup = new Map(words.map(({ id, text }) => [id, text]));
    const rows = await tx.getAllAsync<{ wordId: string; text: string; source_type: string; gap_start: number | null; gap_end: number | null; gap_mode: string | null }>(`
      SELECT e.vocabulary_id AS wordId, e.text, e.source_type, e.gap_start, e.gap_end, e.gap_mode FROM examples e
      JOIN vocabulary_items v ON v.id = e.vocabulary_id WHERE v.deck_id = ?
    `, deck.id);
    const existing = new Set(rows.filter(({ wordId, text, source_type, gap_start, gap_end, gap_mode }) => source_type === 'korean-corpus' || (gap_mode !== 'reading' &&
      gapMatcher.resolve(text, lookup.get(wordId) ?? '', gap_start === null || gap_end === null ? null : { start: gap_start, end: gap_end })))
      .map(({ wordId }) => wordId));
    const dismissed = await tx.getAllAsync<{ wordId: string; text: string }>(`
      SELECT d.vocabulary_id AS wordId, d.normalized_text AS text FROM dismissed_corpus_examples d
      JOIN vocabulary_items v ON v.id = d.vocabulary_id WHERE v.deck_id = ?
    `, deck.id);
    const seen = textSets([...rows, ...dismissed]);
    for (const { id, wordId, word, text, translation, gap, corpus, revision, sentenceId } of suggestions) {
      if (lookup.get(wordId) !== word || existing.has(wordId) || seen.get(wordId)?.has(normalizeExample(text))) continue;
      await tx.runAsync(`INSERT INTO examples (id, vocabulary_id, text, translation, source_type, source_title,
        corpus_revision, corpus_sentence_id, translation_original, highlight_start, highlight_end, gap_start, gap_end, gap_grammar)
        VALUES (?, ?, ?, ?, 'korean-corpus', ?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, wordId, text, translation, corpus.source, revision, sentenceId,
        corpus.translationOriginal === null ? null : Number(corpus.translationOriginal), corpus.highlight?.start ?? null,
        corpus.highlight?.end ?? null, gap?.start ?? null, gap?.end ?? null, corpus.grammar);
      existing.add(wordId);
      added++;
    }
  });
  if (added) libraryChanged(deck.id);
  return added;
}
