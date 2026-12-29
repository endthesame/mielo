import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import type { CardInput, Grade } from 'ts-fsrs';
import { examplesRepository } from '../database/examples-repository';
import { getDatabase } from '../database/database';
import { FSRS_PARAMETERS, FSRS_VERSION, scheduleReview } from './scheduler';

import type { DueCard, SpacedRound, ReviewCard, ReviewRepository } from './review';
import { roundCardsSql, practiceCardsSql, speechVocabularySql } from './review-queries';

import type { SQLiteDatabase } from 'expo-sqlite';
import { scopeCountsSql } from '../database/deck-queries';
import { readDailyLimit } from '../settings/settings-repository';
import { startedTodaySql } from './queue-sql';
import { combineCounts, localDay, planRound, type DailyBudget, type QueueCounts, type ReviewStart } from './study-load';

export async function readBudget(now: Date, connection?: SQLiteDatabase): Promise<DailyBudget | null> {
  try {
    const db = connection ?? await getDatabase();
    const limit = await readDailyLimit(db);
    const row = await db.getFirstAsync<{ used: number }>(startedTodaySql, ...localDay(now));
    return row ? { limit, used: row.used } : null;
  } catch (error) {
    console.warn('Could not read daily study budget', error);
    return null;
  }
}

export async function readQueue(ids: readonly string[], now: Date, connection?: SQLiteDatabase) {
  const db = connection ?? await getDatabase();
  const rows = await db.getAllAsync<QueueCounts>(scopeCountsSql, now.toISOString(), JSON.stringify(ids));
  return { counts: combineCounts(rows), budget: await readBudget(now, db) };
}

async function getRound(ids: readonly string[], now: Date, start: ReviewStart): Promise<SpacedRound> {
  const round: SpacedRound = { cards: [], limited: false };
  if (!ids.length) return round;
  const db = await getDatabase();
  await db.withExclusiveTransactionAsync(async tx => {
    const { counts, budget } = await readQueue(ids, now, tx);
    const plan = planRound(counts, budget, start);
    round.limited = start === 'normal' && plan.size < counts.due + counts.fresh;
    if (plan.size) round.cards = await tx.getAllAsync<DueCard>(
      roundCardsSql, JSON.stringify(ids), now.toISOString(), plan.reviews, plan.fresh,
    );
  });
  return round;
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

export const reviewRepository: ReviewRepository = { getRound, getPracticeCards, getExamples: examplesRepository.list, getSpeechVocabulary, submitReview };
