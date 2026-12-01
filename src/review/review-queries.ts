const cardColumns = `c.id AS cardId, v.text, v.translation, v.reading, v.meaning_note AS meaningNote,
  (SELECT e.text FROM examples e WHERE e.vocabulary_id = v.id ORDER BY e.rowid LIMIT 1) AS example,
  v.accepted_answers AS acceptedAnswers, m.local_uri AS imageName`;

const cardJoins = `FROM learning_cards c JOIN vocabulary_items v ON v.id = c.vocabulary_id
  JOIN decks d ON d.id = v.deck_id
  LEFT JOIN vocabulary_media vm ON vm.vocabulary_id = v.id LEFT JOIN media_assets m ON m.id = vm.media_id`;

const activeCards = `WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL AND c.deleted_at IS NULL
  AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech'`;

export const dueCardsSql = `SELECT ${cardColumns}, s.state_json AS stateJson
  ${cardJoins}
  JOIN review_states s ON s.card_id = c.id
  ${activeCards} AND s.due_at <= ?
  ORDER BY s.due_at, c.created_at, c.id`;

export const practiceCardsSql = `SELECT ${cardColumns}
  ${cardJoins}
  ${activeCards}
  ORDER BY c.created_at, c.id`;
