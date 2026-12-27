const words = `SELECT count(*) FROM vocabulary_items v
  WHERE v.deck_id = d.id AND v.deleted_at IS NULL`;

const due = `SELECT count(*) FROM vocabulary_items v
  JOIN learning_cards c ON c.vocabulary_id = v.id
  JOIN review_states s ON s.card_id = c.id
  WHERE v.deck_id = d.id AND v.deleted_at IS NULL AND c.deleted_at IS NULL
    AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech' AND s.due_at <= ?`;

export const deckCountsSql = `SELECT d.id, (${words}) AS words, (${due}) AS due
  FROM decks d WHERE d.deleted_at IS NULL`;
export const wordCountSql = `SELECT (${words}) AS count FROM decks d WHERE d.id = ? AND d.deleted_at IS NULL`;
export const dueCountSql = `SELECT (${due}) AS count FROM decks d WHERE d.id = ? AND d.deleted_at IS NULL`;
