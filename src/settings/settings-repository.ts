import { parsePreference, updateLanguage, type LanguagePreference } from '../i18n/messages';
import { getDatabase } from '../database/database';
import { canonicalLanguageTag } from '../languages/translation-preference';

export async function readTranslationLanguagePreference(): Promise<string> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'translation_language');
  return row && row.value !== 'system' ? canonicalLanguageTag(row.value) ?? 'system' : 'system';
}

export async function saveTranslationLanguagePreference(value: string): Promise<void> {
  const preference = value === 'system' ? value : canonicalLanguageTag(value);
  if (!preference) throw new RangeError('Invalid translation language');
  const db = await getDatabase();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    'translation_language', preference);
}

export async function getVoiceEnabled(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'voice_enabled');
  return row?.value !== 'false';
}

export async function setVoiceEnabled(enabled: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'voice_enabled', String(enabled));
}

export async function readLanguagePreference() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'interface_language');
  return parsePreference(row?.value);
}

export async function saveLanguagePreference(value: LanguagePreference) {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'interface_language', value);
  updateLanguage(value);
}

export async function getHapticsEnabled(): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM settings WHERE key = ?', 'haptics_enabled');
  return row?.value !== 'false';
}

export async function setHapticsEnabled(enabled: boolean): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'haptics_enabled', String(enabled));
}
