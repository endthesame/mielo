import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import type { Folder, FolderWithStats } from '../folders/folder';
import { t } from '../i18n/messages';
import { getDatabase } from './database';
import { detachAndDeleteFolder, folderStatsSql } from './folder-queries';

export async function requireActiveFolder(db: SQLiteDatabase, id: string | null) {
  if (id === null) return;
  const folder = await db.getFirstAsync('SELECT id FROM folders WHERE id = ? AND deleted_at IS NULL', id);
  if (!folder) throw new Error(t("Folder not found."));
}

export const folderRepository = {
  async getById(id: string) {
    return (await getDatabase()).getFirstAsync<Folder>('SELECT id, name FROM folders WHERE id = ? AND deleted_at IS NULL', id);
  },
  async list() {
    return (await getDatabase()).getAllAsync<Folder>('SELECT id, name FROM folders WHERE deleted_at IS NULL ORDER BY created_at, id');
  },
  async listWithStats(now: Date) {
    return (await getDatabase()).getAllAsync<FolderWithStats>(folderStatsSql, now.toISOString());
  },
  async create(name: string) {
    const folder = { id: randomUUID(), name: name.trim() };
    if (!folder.name) throw new Error(t("Enter a folder name."));
    const now = new Date().toISOString();
    await (await getDatabase()).runAsync(
      'INSERT INTO folders (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)', folder.id, folder.name, now, now,
    );
    return folder;
  },
  async rename(id: string, name: string) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error(t("Enter a folder name."));
    const result = await (await getDatabase()).runAsync(
      'UPDATE folders SET name = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', trimmed, new Date().toISOString(), id,
    );
    if (!result.changes) throw new Error(t("Folder not found."));
  },
  async remove(id: string) {
    const db = await getDatabase();
    const now = new Date().toISOString();
    await db.withExclusiveTransactionAsync(async (tx) => {
      if (!await detachAndDeleteFolder(tx, id, now)) throw new Error(t("Folder not found."));
    });
  },
};
