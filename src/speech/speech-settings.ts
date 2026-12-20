import { Platform } from 'react-native';
import { getDatabase } from '../database/database';
import type { SpeechEngineId } from './speech-engine';

export type SpeechSettings = { engine: SpeechEngineId; autoStop: boolean; useHints: boolean };
const keys = { engine: 'speech_engine', autoStop: 'speech_autostop_enabled', useHints: 'speech_context_hints' } as const;

export const defaultSpeechSettings: SpeechSettings = {
  engine: Platform.OS === 'ios' ? 'ios_native' : 'whisper',
  autoStop: true,
  useHints: true,
};

export async function readSpeechSettings(): Promise<SpeechSettings> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ key: string; value: string }>(
    'SELECT key, value FROM settings WHERE key IN (?, ?, ?)', ...Object.values(keys),
  );
  const values = new Map(rows.map(({ key, value }) => [key, value]));
  return {
    engine: Platform.OS !== 'ios' || values.get(keys.engine) === 'whisper' ? 'whisper' : 'ios_native',
    autoStop: values.get(keys.autoStop) !== 'false',
    useHints: values.get(keys.useHints) !== 'false',
  };
}

export async function saveSpeechSetting<K extends keyof SpeechSettings>(field: K, value: SpeechSettings[K]) {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    keys[field], String(value));
}
