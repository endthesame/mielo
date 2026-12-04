import { randomUUID } from 'expo-crypto';
import { createGapMatcher, type ClozeGap } from '../cloze/cloze-gap';
import type { DeckExample, Example } from '../vocabulary/example';
import { getDatabase } from './database';

type ExampleRow = Omit<Example, 'gap'> & { gapStart: number | null; gapEnd: number | null };
const exampleFields = 'e.id, e.text, e.translation, e.gap_start AS gapStart, e.gap_end AS gapEnd';

function withGap<Row extends ExampleRow>({ gapStart, gapEnd, ...example }: Row) {
  return { ...example, gap: gapStart === null || gapEnd === null ? null : { start: gapStart, end: gapEnd } };
}

export const examplesRepository = {
  async list(wordId: string): Promise<Example[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ExampleRow>(`SELECT ${exampleFields} FROM examples e WHERE e.vocabulary_id = ? ORDER BY e.rowid`, wordId);
    return rows.map(withGap);
  },
  async listByDeck(deckId: string): Promise<DeckExample[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ExampleRow & { wordId: string }>(`
      SELECT ${exampleFields}, e.vocabulary_id AS wordId
      FROM vocabulary_items v JOIN examples e ON e.vocabulary_id = v.id
      JOIN decks d ON d.id = v.deck_id
      WHERE v.deck_id = ? AND v.deleted_at IS NULL AND d.deleted_at IS NULL
    `, deckId);
    return rows.map(withGap);
  },
  async create(wordId: string, text: string, translation: string): Promise<Example> {
    const value = text.trim();
    if (!value) throw new Error('Введите текст примера.');
    const example = { id: randomUUID(), text: value, translation: translation.trim() || null, gap: null };
    const db = await getDatabase();
    const result = await db.runAsync(`INSERT INTO examples (id, vocabulary_id, text, translation)
      SELECT ?, id, ?, ? FROM vocabulary_items WHERE id = ? AND deleted_at IS NULL`, example.id, example.text, example.translation, wordId);
    if (result.changes !== 1) throw new Error('Слово не найдено.');
    return example;
  },
  async setGap(word: { id: string; text: string }, example: Example, gap: ClozeGap | null, language: string): Promise<void> {
    if (gap && !createGapMatcher(language).resolve(example.text, word.text, gap)) throw new Error('Invalid example gap');
    const db = await getDatabase();
    const result = await db.runAsync(`UPDATE examples SET gap_start = ?, gap_end = ?
      WHERE id = ? AND vocabulary_id = ? AND text = ?
      AND EXISTS (SELECT 1 FROM vocabulary_items v WHERE v.id = examples.vocabulary_id AND v.text = ? AND v.deleted_at IS NULL)
    `, gap?.start ?? null, gap?.end ?? null, example.id, word.id, example.text, word.text);
    if (result.changes !== 1) throw new Error('Example or word changed');
  },
  async remove(wordId: string, id: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync('DELETE FROM examples WHERE id = ? AND vocabulary_id = ?', id, wordId);
  },
};
