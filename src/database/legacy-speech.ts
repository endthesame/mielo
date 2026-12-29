import type { SQLiteDatabase } from 'expo-sqlite';

const cleanupKey = 'legacy_speech_cleanup_v1';

// File deletion cannot be rolled back with SQLite. Each step is safe to retry.
export async function migrateLegacySpeech(
  db: SQLiteDatabase,
  removeFile: (location: 'document' | 'cache', name: string) => void,
) {
  if (await db.getFirstAsync('SELECT 1 FROM settings WHERE key = ?', cleanupKey)) return;

  // Clear only the retired selection. The speech registry supplies the platform default.
  await db.runAsync("DELETE FROM settings WHERE key = 'speech_engine' AND value = 'whisper'");
  removeFile('document', 'ggml-tiny.bin');
  removeFile('cache', 'ggml-tiny-download.bin');
  await db.runAsync("INSERT INTO settings (key, value) VALUES (?, 'done')", cleanupKey);
}
