import { enabledCard } from '../review/queue-sql';

export const activeWidgetCards = `FROM vocabulary_items v JOIN decks d ON d.id = v.deck_id
  JOIN learning_cards c ON c.vocabulary_id = v.id
  WHERE d.id = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL AND ${enabledCard}`;

// Vocabulary IDs are random UUIDs. Walking them in order gives a stable shuffle
// without copying the entire deck or storing its contents in the app group.
export const widgetWordsSql = `WITH selection AS (
  SELECT v.id, d.target_language AS language ${activeWidgetCards}
  ORDER BY v.id < ?, v.id LIMIT 49
)
SELECT (SELECT count(*) FROM selection) > 48 AS more, v.id, substr(v.text,1,161) AS text, substr(v.translation,1,161) AS translation,
  s.language, e.text AS example, substr(e.translation,1,120) AS meaning,
  coalesce(e.highlight_start,e.gap_start) AS start, coalesce(e.highlight_end,e.gap_end) AS end
FROM selection s JOIN vocabulary_items v ON v.id = s.id
LEFT JOIN examples e ON e.id = (
  SELECT id FROM examples WHERE vocabulary_id = s.id AND length(text) <= 100
  ORDER BY (highlight_start IS NULL AND gap_start IS NULL), length(text), id LIMIT 1
) ORDER BY v.id < ?, v.id LIMIT 48`;

// Rank a bounded reserve for decks whose current window has no fitting pairs.
// WidgetKit makes the actual fit decision with the device's fonts and width.
export const widgetReserveSql = `SELECT v.id, substr(v.text,1,161) AS text,
  CASE WHEN ? THEN substr(v.translation,1,161) ELSE '' END AS translation
  ${activeWidgetCards}
  ORDER BY max(length(v.text), CASE WHEN ? THEN length(v.translation) ELSE 0 END), v.id
  LIMIT 16`;
