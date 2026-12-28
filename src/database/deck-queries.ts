import { State } from 'ts-fsrs';

const words = `SELECT count(*) FROM vocabulary_items v
  WHERE v.deck_id = d.id AND v.deleted_at IS NULL`;

const due = `SELECT count(*) FROM vocabulary_items v
  JOIN learning_cards c ON c.vocabulary_id = v.id
  JOIN review_states s ON s.card_id = c.id
  WHERE v.deck_id = d.id AND v.deleted_at IS NULL AND c.deleted_at IS NULL
    AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech' AND s.due_at <= ?`;

// The active_card_per_word index guarantees at most one matching card per word.
const counts = `SELECT d.id, count(v.id) AS words, count(*) FILTER (WHERE s.due_at <= ?) AS due,
    avg(CASE
      WHEN c.id IS NULL THEN NULL
      WHEN json_valid(s.state_json) THEN
        CASE WHEN json_extract(s.state_json, '$.state') = ${State.Review} THEN 1 ELSE 0 END
      ELSE 0
    END) AS progress
  FROM decks d
  LEFT JOIN vocabulary_items v ON v.deck_id = d.id AND v.deleted_at IS NULL
  LEFT JOIN learning_cards c ON c.vocabulary_id = v.id AND c.deleted_at IS NULL
    AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech'
  LEFT JOIN review_states s ON s.card_id = c.id
  WHERE d.deleted_at IS NULL`;

export const deckCountsSql = `${counts} GROUP BY d.id`;
export const singleDeckCountsSql = `${counts} AND d.id = ? GROUP BY d.id`;
export const wordCountSql = `SELECT (${words}) AS count FROM decks d WHERE d.id = ? AND d.deleted_at IS NULL`;
export const dueCountSql = `SELECT (${due}) AS count FROM decks d WHERE d.id = ? AND d.deleted_at IS NULL`;
