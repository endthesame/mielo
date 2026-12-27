import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import type { Deck, DeckRepository, NewDeck } from '../decks/deck';
import { getDatabase } from './database';
import { decks } from './schema';
import { requireActiveFolder } from './folder-repository';
import { deleteImageFiles } from '../media/media-store';

export const deckRepository = {
  async listByIds(ids: readonly string[]): Promise<Deck[]> {
    if (!ids.length) return [];
    const db = drizzle(await getDatabase());
    const rows = await db.select().from(decks)
      .where(and(sql`${decks.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`, isNull(decks.deletedAt)));
    const byId = new Map(rows.map(({ deletedAt: _deletedAt, ...deck }) => [deck.id, deck]));
    return [...new Set(ids)].flatMap((id) => byId.get(id) ?? []);
  },
  async getById(id) {
    const db = drizzle(await getDatabase());
    const row = await db.select().from(decks).where(and(eq(decks.id, id), isNull(decks.deletedAt))).get();
    if (!row) return null;
    const { deletedAt: _deletedAt, ...deck } = row;
    return deck;
  },
  async countWords(id) {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(`SELECT count(*) AS count FROM vocabulary_items v
      JOIN decks d ON d.id = v.deck_id WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL`, id);
    return row?.count ?? 0;
  },
  async countDue(id, now) {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(`SELECT count(*) AS count FROM learning_cards c
      JOIN vocabulary_items v ON v.id = c.vocabulary_id JOIN review_states s ON s.card_id = c.id
      JOIN decks d ON d.id = v.deck_id WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL
      AND c.deleted_at IS NULL AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech' AND s.due_at <= ?`, id, now.toISOString());
    return row?.count ?? 0;
  },
  async list(): Promise<Deck[]> {
    const db = drizzle(await getDatabase());
    const rows = await db.select().from(decks).where(isNull(decks.deletedAt)).orderBy(asc(decks.createdAt));
    return rows.map(({ deletedAt: _deletedAt, ...deck }) => deck);
  },

  async create(input: NewDeck): Promise<Deck> {
    const name = input.name.trim();
    const targetLanguage = input.targetLanguage.trim();
    const translationLanguage = input.translationLanguage.trim();
    if (!name || !targetLanguage || !translationLanguage) {
      throw new Error(t("Enter a deck name and its languages."));
    }
    const now = new Date().toISOString();
    const deck: Deck = { id: randomUUID(), name, color: input.color ?? null, targetLanguage, translationLanguage, folderId: input.folderId ?? null, createdAt: now, updatedAt: now };
    await (await getDatabase()).withExclusiveTransactionAsync(async (tx) => {
      await requireActiveFolder(tx, deck.folderId);
      await drizzle(tx).insert(decks).values(deck);
    });
    return deck;
  },
  async update(id, { name, color, folderId, translationLanguage }) {
    const trimmed = name.trim();
    if (!trimmed) throw new Error(t("Enter a deck name."));
    const language = translationLanguage.trim();
    if (!language) throw new Error(t("Choose a translation language."));
    let updated: Deck | undefined;
    await (await getDatabase()).withExclusiveTransactionAsync(async (tx) => {
      if (folderId !== undefined) await requireActiveFolder(tx, folderId);
      const [row] = await drizzle(tx).update(decks).set({ name: trimmed, color, folderId, translationLanguage: language, updatedAt: new Date().toISOString() })
        .where(and(eq(decks.id, id), isNull(decks.deletedAt))).returning();
      if (!row) throw new Error(t("Deck not found."));
      const { deletedAt: _deletedAt, ...deck } = row;
      updated = deck;
    });
    return updated!;
  },
  async moveToFolder(ids, folderId) {
    const selected = [...new Set(ids)];
    if (!selected.length) return;
    await (await getDatabase()).withExclusiveTransactionAsync(async (tx) => {
      await requireActiveFolder(tx, folderId);
      const result = await tx.runAsync(`UPDATE decks SET folder_id = ?, updated_at = ?
        WHERE deleted_at IS NULL AND id IN (SELECT value FROM json_each(?))`,
      folderId, new Date().toISOString(), JSON.stringify(selected));
      if (result.changes !== selected.length) throw new Error(t("Deck not found."));
    });
  },
  async remove(id) {
    const now = new Date().toISOString();
    const db = await getDatabase();
    let files: string[] = [];
    await db.withExclusiveTransactionAsync(async (tx) => {
      const result = await tx.runAsync('UPDATE decks SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', now, now, id);
      if (result.changes !== 1) throw new Error(t("Deck not found."));
      await tx.runAsync('UPDATE learning_cards SET deleted_at = ?, enabled = 0 WHERE deleted_at IS NULL AND vocabulary_id IN (SELECT id FROM vocabulary_items WHERE deck_id = ? AND deleted_at IS NULL)', now, id);
      await tx.runAsync('UPDATE vocabulary_items SET deleted_at = ?, updated_at = ? WHERE deck_id = ? AND deleted_at IS NULL', now, now, id);
      const media = await tx.getAllAsync<{ id: string; local_uri: string }>(`SELECT m.id, m.local_uri FROM media_assets m
        JOIN vocabulary_media vm ON vm.media_id = m.id JOIN vocabulary_items v ON v.id = vm.vocabulary_id WHERE v.deck_id = ?`, id);
      files = media.map((item) => item.local_uri);
      await tx.runAsync('DELETE FROM vocabulary_media WHERE vocabulary_id IN (SELECT id FROM vocabulary_items WHERE deck_id = ?)', id);
      for (const item of media) await tx.runAsync('DELETE FROM media_assets WHERE id = ?', item.id);
      await tx.runAsync('DELETE FROM examples WHERE vocabulary_id IN (SELECT id FROM vocabulary_items WHERE deck_id = ?)', id);
    });
    deleteImageFiles(files);
  },
} satisfies DeckRepository & { listByIds(ids: readonly string[]): Promise<Deck[]> };
