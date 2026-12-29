import { State } from 'ts-fsrs';

export const enabledCard = "c.deleted_at IS NULL AND c.enabled = 1 AND c.exercise_type = 'cue_to_speech'";
export const state = "CASE WHEN json_valid(s.state_json) THEN json_extract(s.state_json, '$.state') END";
export const fresh = `${state} = ${State.New}`;
export const returning = `${state} IN (${State.Learning}, ${State.Relearning}, ${State.Review})`;
export const review = `${state} = ${State.Review}`;

export const startedTodaySql = `SELECT count(DISTINCT card_id) AS used FROM review_logs
  WHERE reviewed_at >= ? AND reviewed_at < ? AND json_extract(before_json, '$.state') = ${State.New}`;
