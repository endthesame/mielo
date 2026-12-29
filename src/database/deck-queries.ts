import { enabledCard, fresh, returning, review } from '../review/queue-sql';

export const wordCountSql = `SELECT count(*) AS count FROM vocabulary_items v JOIN decks d ON d.id = v.deck_id
  WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL`;

export const dueCountSql = `SELECT count(*) AS count FROM vocabulary_items v JOIN decks d ON d.id = v.deck_id
  JOIN learning_cards c ON c.vocabulary_id = v.id JOIN review_states s ON s.card_id = c.id
  WHERE s.due_at <= ? AND d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL
    AND ${enabledCard} AND ${returning}`;

// The active_card_per_word index guarantees at most one matching card per word.
const counts = `SELECT d.id, count(v.id) AS words,
    count(*) FILTER (WHERE s.due_at <= clock.now AND ${returning}) AS due,
    count(*) FILTER (WHERE s.due_at <= clock.now AND ${fresh}) AS fresh,
    count(*) FILTER (WHERE ${fresh}) AS unseen,
    count(*) FILTER (WHERE s.card_id IS NOT NULL AND COALESCE((${fresh}) OR (${returning}), 0) = 0) AS invalid,
    min(s.due_at) FILTER (WHERE s.due_at > clock.now AND ((${fresh}) OR (${returning}))) AS nextAt,
    avg(CASE WHEN c.id IS NULL THEN NULL WHEN ${review} THEN 1 ELSE 0 END) AS progress
  FROM decks d CROSS JOIN (SELECT ? AS now) clock
  LEFT JOIN vocabulary_items v ON v.deck_id = d.id AND v.deleted_at IS NULL
  LEFT JOIN learning_cards c ON c.vocabulary_id = v.id AND ${enabledCard}
  LEFT JOIN review_states s ON s.card_id = c.id
  WHERE d.deleted_at IS NULL`;

export const deckCountsSql = `${counts} GROUP BY d.id`;
export const singleDeckCountsSql = `${counts} AND d.id = ? GROUP BY d.id`;
export const scopeCountsSql = `${counts} AND d.id IN (SELECT value FROM json_each(?)) GROUP BY d.id`;
