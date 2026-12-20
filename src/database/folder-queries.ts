import type { SQLiteDatabase } from 'expo-sqlite';

export async function detachAndDeleteFolder(db: Pick<SQLiteDatabase, 'runAsync'>, id: string, now: string) {
  const result = await db.runAsync(
    'UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', now, now, id,
  );
  if (!result.changes) return false;
  await db.runAsync('UPDATE decks SET folder_id = NULL, updated_at = ? WHERE folder_id = ?', now, id);
  return true;
}

export const folderStatsSql = `WITH active_decks AS (
  SELECT d.id, d.folder_id FROM decks d JOIN folders f ON f.id = d.folder_id
  WHERE d.deleted_at IS NULL AND f.deleted_at IS NULL
), deck_counts AS (
  SELECT folder_id, COUNT(*) AS count FROM active_decks GROUP BY folder_id
), word_counts AS (
  SELECT d.folder_id, COUNT(*) AS count FROM active_decks d
  JOIN vocabulary_items v ON v.deck_id = d.id AND v.deleted_at IS NULL GROUP BY d.folder_id
), due_counts AS (
  SELECT d.folder_id, COUNT(*) AS count FROM active_decks d
  JOIN vocabulary_items v ON v.deck_id = d.id AND v.deleted_at IS NULL
  JOIN learning_cards c ON c.vocabulary_id = v.id
  JOIN review_states s ON s.card_id = c.id
  WHERE c.deleted_at IS NULL AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech' AND s.due_at <= ?
  GROUP BY d.folder_id
)
SELECT f.id, f.name, COALESCE(d.count, 0) AS deckCount, COALESCE(w.count, 0) AS wordCount,
  COALESCE(s.count, 0) AS dueCount
FROM folders f LEFT JOIN deck_counts d ON d.folder_id = f.id
LEFT JOIN word_counts w ON w.folder_id = f.id LEFT JOIN due_counts s ON s.folder_id = f.id
WHERE f.deleted_at IS NULL ORDER BY f.created_at, f.id`;
