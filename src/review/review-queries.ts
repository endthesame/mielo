const cardColumns = `c.id AS cardId, d.id AS deckId, d.name AS deckName, d.target_language AS targetLanguage,
  d.translation_language AS translationLanguage, v.text, v.translation, v.reading, v.meaning_note AS meaningNote,
  (SELECT e.text FROM examples e WHERE e.vocabulary_id = v.id ORDER BY e.rowid LIMIT 1) AS example,
  v.accepted_answers AS acceptedAnswers, m.local_uri AS imageName`;

const deckCards = `FROM learning_cards c JOIN vocabulary_items v ON v.id = c.vocabulary_id
  JOIN decks d ON d.id = v.deck_id`;
const cardJoins = `${deckCards}
  LEFT JOIN vocabulary_media vm ON vm.vocabulary_id = v.id LEFT JOIN media_assets m ON m.id = vm.media_id`;

const activeCards = `WHERE d.id IN (SELECT value FROM json_each(?)) AND d.deleted_at IS NULL AND v.deleted_at IS NULL AND c.deleted_at IS NULL
  AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech'`;

const dueFilter = `JOIN review_states s ON s.card_id = c.id
  ${activeCards} AND s.due_at <= ?`;

export const countDueCardsSql = `SELECT count(*) AS count ${cardJoins} ${dueFilter}`;

export const dueCardsSql = `SELECT ${cardColumns}, s.state_json AS stateJson
  ${cardJoins}
  ${dueFilter}
  ORDER BY s.due_at, c.created_at, c.id`;

export const practiceCardsSql = `SELECT ${cardColumns}
  ${cardJoins}
  ${activeCards}
  ORDER BY c.created_at, c.id`;

export const speechVocabularySql = `SELECT DISTINCT trim(v.text) AS text
  ${deckCards} ${activeCards}
  AND d.target_language = ? AND length(trim(v.text)) BETWEEN 1 AND 60
  ORDER BY random() LIMIT 20`;
