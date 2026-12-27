import type { SQLiteDatabase } from 'expo-sqlite';

export async function detachAndDeleteFolder(db: Pick<SQLiteDatabase, 'runAsync'>, id: string, now: string) {
  const result = await db.runAsync(
    'UPDATE folders SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', now, now, id,
  );
  if (!result.changes) return false;
  await db.runAsync('UPDATE decks SET folder_id = NULL, updated_at = ? WHERE folder_id = ?', now, id);
  return true;
}
