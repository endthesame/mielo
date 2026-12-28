import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import { createGapMatcher, type ClozeGap } from '../cloze/cloze-gap';
import type { DeckExample, Example } from '../vocabulary/example';
import { normalizeExample } from '../korean-examples/match';
import { getDatabase } from './database';

type ExampleRow = Omit<Example, 'gap' | 'corpus'> & {
  gapStart: number | null; gapEnd: number | null;
  sourceType: string; source: string | null; translationOriginal: number | null;
  highlightStart: number | null; highlightEnd: number | null; grammar: string | null;
};
const exampleFields = `e.id, e.text, e.translation, e.gap_start AS gapStart, e.gap_end AS gapEnd,
  e.source_type AS sourceType, e.source_title AS source, e.translation_original AS translationOriginal,
  e.highlight_start AS highlightStart, e.highlight_end AS highlightEnd, e.gap_grammar AS grammar`;

function withGap<Row extends ExampleRow>(row: Row) {
  const { gapStart, gapEnd, sourceType, source, translationOriginal, highlightStart, highlightEnd, grammar, ...example } = row;
  const gap = gapStart === null || gapEnd === null ? null : { start: gapStart, end: gapEnd };
  if (sourceType === 'ai') return { ...example, gap, ai: true };
  if (sourceType !== 'korean-corpus') return { ...example, gap };
  const highlight = highlightStart === null || highlightEnd === null ? null : { start: highlightStart, end: highlightEnd };
  return { ...example, gap, corpus: {
    source: source ?? 'Korean Learning Sentences', translationOriginal: translationOriginal === null ? null : Boolean(translationOriginal),
    highlight, grammar,
  } };
}

export async function listExamplesByDecks(deckIds: readonly string[]): Promise<DeckExample[]> {
  if (!deckIds.length) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<ExampleRow & { wordId: string }>(`
    SELECT ${exampleFields}, e.vocabulary_id AS wordId
    FROM vocabulary_items v JOIN examples e ON e.vocabulary_id = v.id
    JOIN decks d ON d.id = v.deck_id
    WHERE v.deck_id IN (SELECT value FROM json_each(?)) AND v.deleted_at IS NULL AND d.deleted_at IS NULL
  `, JSON.stringify(deckIds));
  return rows.map(withGap);
}

export async function saveAiExamples(deck: { id: string; targetLanguage: string; translationLanguage: string },
  rows: { word: { id: string; text: string; translation: string }; example: { text: string; translation: string } }[]) {
  const db = await getDatabase();
  let added = 0;
  await db.withExclusiveTransactionAsync(async tx => {
    for (const { word, example } of rows) {
      const result = await tx.runAsync(`INSERT INTO examples (id, vocabulary_id, text, translation, source_type)
        SELECT ?, v.id, ?, ?, 'ai' FROM vocabulary_items v JOIN decks d ON v.deck_id = d.id
        WHERE v.id = ? AND v.text = ? AND v.translation = ? AND d.id = ? AND d.target_language = ?
        AND d.translation_language = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM examples WHERE vocabulary_id = v.id)`,
        randomUUID(), example.text.trim(), example.translation.trim() || null, word.id, word.text, word.translation,
        deck.id, deck.targetLanguage, deck.translationLanguage);
      added += result.changes;
    }
  });
  return added;
}

export const examplesRepository = {
  async list(wordId: string): Promise<Example[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ExampleRow>(`SELECT ${exampleFields} FROM examples e WHERE e.vocabulary_id = ? ORDER BY e.rowid`, wordId);
    return rows.map(withGap);
  },
  listByDeck: (deckId: string) => listExamplesByDecks([deckId]),
  async create(wordId: string, text: string, translation: string, ai = false): Promise<Example> {
    const value = text.trim();
    if (!value) throw new Error(t("Enter an example sentence."));
    const example = { id: randomUUID(), text: value, translation: translation.trim() || null, gap: null, ai };
    const db = await getDatabase();
    const result = await db.runAsync(`INSERT INTO examples (id, vocabulary_id, text, translation, source_type)
      SELECT ?, id, ?, ?, ? FROM vocabulary_items WHERE id = ? AND deleted_at IS NULL`, example.id, example.text, example.translation, ai ? 'ai' : 'manual', wordId);
    if (result.changes !== 1) throw new Error(t("Word not found."));
    return example;
  },
  async setGap(word: { id: string; text: string }, example: Example, gap: ClozeGap | null, language: string): Promise<void> {
    if (gap && !createGapMatcher(language).resolve(example.text, word.text, gap)) throw new Error('Invalid example gap');
    const db = await getDatabase();
    const result = await db.runAsync(`UPDATE examples SET gap_start = ?, gap_end = ?, gap_grammar = CASE WHEN gap_start IS ? AND gap_end IS ? THEN gap_grammar END
      WHERE id = ? AND vocabulary_id = ? AND text = ?
      AND EXISTS (SELECT 1 FROM vocabulary_items v WHERE v.id = examples.vocabulary_id AND v.text = ? AND v.deleted_at IS NULL)
    `, gap?.start ?? null, gap?.end ?? null, gap?.start ?? null, gap?.end ?? null, example.id, word.id, example.text, word.text);
    if (result.changes !== 1) throw new Error('Example or word changed');
  },
  async remove(wordId: string, id: string): Promise<void> {
    const db = await getDatabase();
    await db.withExclusiveTransactionAsync(async (tx) => {
      const row = await tx.getFirstAsync<{ text: string; source_type: string }>(
        'SELECT text, source_type FROM examples WHERE id = ? AND vocabulary_id = ?', id, wordId);
      if (row?.source_type === 'korean-corpus') {
        await tx.runAsync('INSERT OR IGNORE INTO dismissed_corpus_examples VALUES (?, ?)', wordId, normalizeExample(row.text));
      }
      await tx.runAsync('DELETE FROM examples WHERE id = ? AND vocabulary_id = ?', id, wordId);
    });
  },
};
