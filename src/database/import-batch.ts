import { t } from '../i18n/messages';
import type { SQLiteDatabase, SQLiteStatement } from 'expo-sqlite';
import { initialReviewState } from '../review/scheduler';
import { ImportIndex, type WordPair, MAX_IMPORT_ROWS, type ImportRow } from '../vocabulary/import/import-row';

// Called inside a transaction. Recheck the deck and duplicates immediately before writing.
export async function insertImportBatch(tx: SQLiteDatabase, deckId: string, rows: ImportRow[], createId: () => string, now: Date, pair?: { source: string; target: string }): Promise<{ added: number; skipped: number }> {
  if (!deckId || rows.length === 0 || rows.length > MAX_IMPORT_ROWS) throw new Error(t("Invalid number of entries."));
  const deck = await tx.getFirstAsync<{ id: string; source: string; target: string }>('SELECT id, target_language AS source, translation_language AS target FROM decks WHERE id = ? AND deleted_at IS NULL', deckId);
  if (!deck) throw new Error(t("Deck not found."));
  if (pair && (deck.source !== pair.source || deck.target !== pair.target)) throw new Error('Deck language changed');
  const existing = await tx.getAllAsync<WordPair>('SELECT text, translation FROM vocabulary_items WHERE deck_id = ? AND deleted_at IS NULL', deckId);
  const seen = new ImportIndex(existing);
  const statements: SQLiteStatement[] = [];
  let added = 0, skipped = 0;
  try {
    const wordStatement = await tx.prepareAsync(`INSERT INTO vocabulary_items
      (id, deck_id, text, translation, reading, meaning_note, accepted_answers, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    statements.push(wordStatement);
    const cardStatement = await tx.prepareAsync(`INSERT INTO learning_cards
      (id, vocabulary_id, exercise_type, cue_mode, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
    statements.push(cardStatement);
    const stateStatement = await tx.prepareAsync('INSERT INTO review_states (card_id, fsrs_version, state_json, due_at) VALUES (?, ?, ?, ?)');
    statements.push(stateStatement);
    const exampleStatement = rows.some(row => row.example) ? await tx.prepareAsync(`INSERT INTO examples
      (id, vocabulary_id, text, translation, source_type, gap_start, gap_end, gap_mode, gap_grammar)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`) : null;
    if (exampleStatement) statements.push(exampleStatement);
    const timestamp = now.toISOString();
    const state = initialReviewState(now);
    for (const row of rows) {
      const text = row.text.trim(), translation = row.translation.trim();
      if (!text || !translation) throw new Error(t("Row {line}: a word and translation are required.", { line: row.line }));
      const match = seen.add(row);
      if (match.duplicate || (match.previous && !row.separate)) { skipped++; continue; }
      const wordId = createId(), cardId = createId();
      await wordStatement.executeAsync(wordId, deckId, text, translation, row.reading.trim() || null, row.meaningNote.trim() || null, '[]', timestamp, timestamp);
      await cardStatement.executeAsync(cardId, wordId, 'cue_to_speech', 'image_or_translation', 1, timestamp);
      await stateStatement.executeAsync(cardId, state.version, state.json, state.dueAt);
      if (row.example && exampleStatement) {
        await exampleStatement.executeAsync(createId(), wordId, row.example.text.trim(), row.example.translation.trim() || null,
          row.example.ai === false ? 'manual' : 'ai',
          row.example.gap?.start ?? null, row.example.gap?.end ?? null, row.example.gapMode ?? null, row.example.grammar ?? null);
      }
      added++;
    }
  } finally {
    for (const statement of statements.reverse()) await statement.finalizeAsync();
  }
  return { added, skipped };
}
