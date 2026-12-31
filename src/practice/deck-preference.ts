import { getDatabase } from '../database/database';

export function deckPreference<T extends string>(prefix: string, choices: readonly { key: T }[], fallback: T) {
  return {
    async read(deckId: string): Promise<T> {
      const db = await getDatabase();
      const row = await db.getFirstAsync<{ value: string }>(
        'SELECT value FROM settings WHERE key = ?', `${prefix}:${deckId}`,
      );
      return choices.find(({ key }) => key === row?.value)?.key ?? fallback;
    },
    async write(deckId: string, value: T) {
      const db = await getDatabase();
      await db.runAsync(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        `${prefix}:${deckId}`, value,
      );
    },
  };
}
