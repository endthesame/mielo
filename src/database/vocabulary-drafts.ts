import type { SQLiteDatabase } from 'expo-sqlite';
import { decodeDraft, type CardDraft } from '../vocabulary/drafts/draft';

export async function draftCount(db: SQLiteDatabase, deckId: string) {
  const row = await db.getFirstAsync<{ item_count: number }>(
    'SELECT item_count FROM vocabulary_drafts WHERE deck_id = ?', deckId);
  return row?.item_count ?? 0;
}

export async function readDraft(db: SQLiteDatabase, deckId: string) {
  const row = await db.getFirstAsync<{ version: number; payload: string }>(
    'SELECT version, payload FROM vocabulary_drafts WHERE deck_id = ?', deckId);
  if (!row) return null;
  if (row.version !== 1) throw new Error('Unsupported draft format');
  return decodeDraft(row.payload);
}

export async function writeDraft(db: SQLiteDatabase, deckId: string, draft: CardDraft | null) {
  if (!draft?.rows.length) {
    await db.runAsync('DELETE FROM vocabulary_drafts WHERE deck_id = ?', deckId);
    return;
  }
  const result = await db.runAsync(`
    INSERT INTO vocabulary_drafts (deck_id, version, item_count, payload)
    SELECT id, 1, ?, ? FROM decks WHERE id = ? AND deleted_at IS NULL
    ON CONFLICT(deck_id) DO UPDATE SET
      version = excluded.version, item_count = excluded.item_count, payload = excluded.payload
  `, draft.rows.length, JSON.stringify(draft), deckId);
  if (!result.changes) throw new Error('Deck unavailable');
}
