import { libraryChanged } from './library-changes';
import { draftCount, readDraft, writeDraft } from './vocabulary-drafts';
import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { initialReviewState } from '../review/scheduler';
import type { UpdateVocabularyItem, VocabularyItem, VocabularyRepository } from '../vocabulary/vocabulary';
import { getDatabase } from './database';
import { decks, vocabularyItems } from './schema';
import { examplesRepository } from './examples-repository';
import { readImage, writeMaterials } from './card-materials';
import { deleteImageFiles, imageExists } from '../media/media-store';
import { insertImportBatch } from './import-batch';

export async function listWordsByDecks(deckIds: readonly string[]): Promise<VocabularyItem[]> {
  if (!deckIds.length) return [];
  const db = drizzle(await getDatabase());
  const rows = await db.select({ word: vocabularyItems }).from(vocabularyItems)
    .innerJoin(decks, eq(vocabularyItems.deckId, decks.id))
    .where(and(sql`${decks.id} IN (SELECT value FROM json_each(${JSON.stringify(deckIds)}))`,
      isNull(decks.deletedAt), isNull(vocabularyItems.deletedAt)))
    .orderBy(asc(vocabularyItems.createdAt), asc(vocabularyItems.id));
  return rows.map(({ word: { deletedAt: _deletedAt, ...word } }) => word);
}

const updateListeners = new Set<(word: VocabularyItem) => void>();

export const vocabularyRepository: VocabularyRepository = {
  subscribeToUpdates(listener) {
    updateListeners.add(listener);
    return () => { updateListeners.delete(listener); };
  },
  async materials(wordId) {
    const db = await getDatabase();
    const [examples, image] = await Promise.all([examplesRepository.list(wordId), readImage(db, wordId)]);
    return { examples, image };
  },
  draftCount: async id => draftCount(await getDatabase(), id),
  readDraft: async id => readDraft(await getDatabase(), id),
  writeDraft: async (id, draft) => writeDraft(await getDatabase(), id, draft),

  async importBatch(deckId, rows, pair, remaining) {
    const db = await getDatabase();
    let result = { added: 0, skipped: 0 };
    await db.withExclusiveTransactionAsync(async (tx) => {
      result = await insertImportBatch(tx, deckId, rows, randomUUID, new Date(), pair);
      // File imports leave the card draft untouched.
      if (remaining !== undefined) await writeDraft(tx, deckId, remaining);
    });
    if (result.added) libraryChanged(deckId);
    return result;
  },
  listByDeck: (deckId) => listWordsByDecks([deckId]),

  async createMany(deckId, inputs, remaining) {
    if (!inputs.length) return [];
    const now = new Date();
    // Keep entry order when the deck is reopened and sorted by creation time.
    const items = inputs.map((input, index): VocabularyItem => {
      if (input.image && !imageExists(input.image)) throw new Error('Missing image');
      const text = input.text.trim();
      const translation = input.translation.trim();
      if (!text || !translation) throw new Error(t("Enter a word and its translation."));
      const timestamp = new Date(now.getTime() + index).toISOString();
      return {
        id: randomUUID(), deckId, text, translation,
        reading: input.reading?.trim() || null, meaningNote: input.meaningNote?.trim() || null,
        acceptedAnswers: input.acceptedAnswers?.map(value => value.trim()).filter(Boolean) ?? [],
        createdAt: timestamp, updatedAt: timestamp,
      };
    });
    const state = initialReviewState(now);
    const sqlite = await getDatabase();
    await sqlite.withExclusiveTransactionAsync(async (tx) => {
      const db = drizzle(tx);
      const deck = await db.select({ id: decks.id }).from(decks)
        .where(and(eq(decks.id, deckId), isNull(decks.deletedAt))).get();
      if (!deck) throw new Error(t("Deck not found."));
      for (const [index, item] of items.entries()) {
        const cardId = randomUUID();
        await db.insert(vocabularyItems).values(item);
        await tx.runAsync(
          'INSERT INTO learning_cards (id, vocabulary_id, exercise_type, cue_mode, enabled, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          cardId, item.id, 'cue_to_speech', 'image_or_translation', 1, item.createdAt,
        );
        await tx.runAsync(
          'INSERT INTO review_states (card_id, fsrs_version, state_json, due_at) VALUES (?, ?, ?, ?)',
          cardId, state.version, state.json, state.dueAt,
        );
        await writeMaterials(tx, item.id, inputs[index]);
      }
      await writeDraft(tx, deckId, remaining);
    });
    libraryChanged(deckId);
    return items;
  },

  async update(id: string, input: UpdateVocabularyItem): Promise<VocabularyItem> {
    const text = input.text.trim();
    const translation = input.translation.trim();
    if (!text || !translation) throw new Error(t("Enter a word and its translation."));
    if (input.image && !imageExists(input.image)) throw new Error('Missing image');
    const sqlite = await getDatabase();
    let files: string[] = [];
    let item: VocabularyItem | undefined;
    await sqlite.withExclusiveTransactionAsync(async tx => {
      const db = drizzle(tx);
      const rows = await db.update(vocabularyItems).set({
        text, translation, reading: input.reading?.trim() || null,
        acceptedAnswers: input.acceptedAnswers?.map((value) => value.trim()).filter(Boolean) ?? [],
        meaningNote: input.meaningNote?.trim() || null, updatedAt: new Date().toISOString(),
      }).where(and(eq(vocabularyItems.id, id), isNull(vocabularyItems.deletedAt))).returning();
      if (!rows[0]) throw new Error(t("Word not found."));
      const { deletedAt: _deletedAt, ...updated } = rows[0];
      item = updated;
      files = await writeMaterials(tx, id, input);
    });
    deleteImageFiles(files);
    if (!item) throw new Error(t("Word not found."));
    libraryChanged(item.deckId);
    for (const listener of updateListeners) listener(item);
    return item;
  },

  async remove(id: string): Promise<void> {
    const now = new Date().toISOString();
    const db = await getDatabase();
    let files: string[] = [];
    await db.withExclusiveTransactionAsync(async (tx) => {
      const result = await tx.runAsync(
        'UPDATE vocabulary_items SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL', now, now, id,
      );
      if (result.changes !== 1) throw new Error(t("Word not found."));
      await tx.runAsync('UPDATE learning_cards SET deleted_at = ?, enabled = 0 WHERE vocabulary_id = ? AND deleted_at IS NULL', now, id);
      const media = await tx.getAllAsync<{ id: string; local_uri: string }>('SELECT m.id, m.local_uri FROM media_assets m JOIN vocabulary_media vm ON vm.media_id = m.id WHERE vm.vocabulary_id = ?', id);
      files = media.map((item) => item.local_uri);
      await tx.runAsync('DELETE FROM vocabulary_media WHERE vocabulary_id = ?', id);
      for (const item of media) await tx.runAsync('DELETE FROM media_assets WHERE id = ?', item.id);
      await tx.runAsync('DELETE FROM examples WHERE vocabulary_id = ?', id);
    });
    libraryChanged();
    deleteImageFiles(files);
  },
};
