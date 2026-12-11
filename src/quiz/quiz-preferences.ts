import type { Message } from '../i18n/messages';
import { getDatabase } from '../database/database';
import type { QuizMode } from './quiz';

export const defaultQuizMode: QuizMode = 'mixed';

export const quizModes = [
  { key: 'word-to-translation', label: "Word → translation" },
  { key: 'translation-to-word', label: "Translation → word" },
  { key: 'mixed', label: "Mixed" },
] as const satisfies readonly { key: QuizMode; label: Message }[];

function preferenceKey(deckId: string): string {
  return `quiz_direction:${deckId}`;
}

export async function getQuizMode(deckId: string): Promise<QuizMode> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?', preferenceKey(deckId),
  );
  return quizModes.find(({ key }) => key === row?.value)?.key ?? defaultQuizMode;
}

export async function setQuizMode(deckId: string, mode: QuizMode): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    preferenceKey(deckId), mode,
  );
}
