import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import type { CardInput, Grade } from 'ts-fsrs';
import { getDatabase } from '../database/database';
import { FSRS_PARAMETERS, FSRS_VERSION, scheduleReview } from './scheduler';

import type { DueCard, ReviewCard, ReviewRepository } from './review';
import { countDueCardsSql, dueCardsSql, practiceCardsSql, speechVocabularySql } from './review-queries';

export async function countDueCards(deckIds: readonly string[], now: Date): Promise<number> {
  if (!deckIds.length) return 0;
  const row = await (await getDatabase()).getFirstAsync<{ count: number }>(
    countDueCardsSql, JSON.stringify(deckIds), now.toISOString(),
  );
  return row?.count ?? 0;
}

export async function getDueCards(deckIds: readonly string[], now: Date): Promise<DueCard[]> {
  if (!deckIds.length) return [];
  const db = await getDatabase();
  return db.getAllAsync<DueCard>(dueCardsSql, JSON.stringify(deckIds), now.toISOString());
}

export async function getPracticeCards(deckIds: readonly string[]): Promise<ReviewCard[]> {
  if (!deckIds.length) return [];
  const db = await getDatabase();
  return db.getAllAsync<ReviewCard>(practiceCardsSql, JSON.stringify(deckIds));
}

async function getSpeechVocabulary(deckIds: readonly string[], language: string): Promise<string[]> {
  if (!deckIds.length) return [];
  const words = await (await getDatabase()).getAllAsync<{ text: string }>(
    speechVocabularySql, JSON.stringify(deckIds), language,
  );
  return words.map(({ text }) => text);
}

export async function submitReview(card: DueCard, rating: Grade, now: Date): Promise<void> {
  const db = await getDatabase();
  const { card: next, log } = scheduleReview(JSON.parse(card.stateJson) as CardInput, rating, now);
  await db.withExclusiveTransactionAsync(async (tx) => {
    const result = await tx.runAsync(`UPDATE review_states SET state_json = ?, due_at = ?, fsrs_version = ?
      WHERE card_id = ? AND state_json = ? AND EXISTS (
        SELECT 1 FROM learning_cards c JOIN vocabulary_items v ON v.id = c.vocabulary_id
        JOIN decks d ON d.id = v.deck_id WHERE c.id = review_states.card_id
        AND c.deleted_at IS NULL AND c.enabled = 1 AND v.deleted_at IS NULL AND d.deleted_at IS NULL
      )`, JSON.stringify(next), next.due.toISOString(), FSRS_VERSION, card.cardId, card.stateJson);
    if (result.changes !== 1) throw new Error(t("The card has already changed or been deleted."));
    await tx.runAsync(`INSERT INTO review_logs
      (id, card_id, rating, reviewed_at, fsrs_version, parameters_json, before_json, after_json, log_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, randomUUID(), card.cardId, rating, now.toISOString(), FSRS_VERSION,
      JSON.stringify(FSRS_PARAMETERS), card.stateJson, JSON.stringify(next), JSON.stringify(log));
  });
}

export const reviewRepository: ReviewRepository = { getDueCards, getPracticeCards, getSpeechVocabulary, submitReview };
