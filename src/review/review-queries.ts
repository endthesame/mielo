import { enabledCard, fresh, returning, review } from './queue-sql';

const cardColumns = `c.id AS cardId, v.id AS vocabularyId, d.id AS deckId, d.name AS deckName, d.target_language AS targetLanguage,
  d.translation_language AS translationLanguage, v.text, v.translation, v.reading, v.meaning_note AS meaningNote,
  (SELECT e.vocabulary_id FROM examples e WHERE e.vocabulary_id = v.id LIMIT 1) AS exampleWordId,
  v.accepted_answers AS acceptedAnswers, m.local_uri AS imageName`;

const deckCards = `FROM learning_cards c JOIN vocabulary_items v ON v.id = c.vocabulary_id
  JOIN decks d ON d.id = v.deck_id`;
const cardJoins = `${deckCards}
  LEFT JOIN vocabulary_media vm ON vm.vocabulary_id = v.id LEFT JOIN media_assets m ON m.id = vm.media_id`;

const activeCards = `WHERE d.id IN (SELECT value FROM json_each(?)) AND d.deleted_at IS NULL AND v.deleted_at IS NULL AND ${enabledCard}`;

// Limit lightweight IDs before reading examples, media and serialized FSRS state.
export const roundCardsSql = `WITH candidates AS (
    SELECT c.id, c.created_at, s.due_at, CASE WHEN ${fresh} THEN 2 WHEN ${review} THEN 1 ELSE 0 END AS priority
    ${deckCards} JOIN review_states s ON s.card_id = c.id
    ${activeCards} AND s.due_at <= ? AND ((${returning}) OR (${fresh}))
  ), reviews AS (
    SELECT * FROM candidates WHERE priority < 2 ORDER BY priority, due_at, created_at, id LIMIT ?
  ), newCards AS (
    SELECT * FROM candidates WHERE priority = 2 ORDER BY created_at, id LIMIT ?
  ), picked AS (SELECT * FROM reviews UNION ALL SELECT * FROM newCards)
  SELECT ${cardColumns}, s.state_json AS stateJson
  ${cardJoins} JOIN picked p ON p.id = c.id JOIN review_states s ON s.card_id = c.id
  ORDER BY p.priority, CASE WHEN p.priority < 2 THEN p.due_at END, p.created_at, p.id`;

export const practiceCardsSql = `SELECT ${cardColumns}
  ${cardJoins}
  ${activeCards}
  ORDER BY c.created_at, c.id`;

export const speechVocabularySql = `SELECT DISTINCT trim(v.text) AS text
  ${deckCards} ${activeCards}
  AND d.target_language = ? AND length(trim(v.text)) BETWEEN 1 AND 60
  ORDER BY random() LIMIT 20`;
