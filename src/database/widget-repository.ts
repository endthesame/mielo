import { activeWidgetCards, widgetReserveSql, widgetWordsSql } from './widget-queries';
import { parseSettings, type WidgetSettings } from '../widgets/rotation';
import { getDatabase } from './database';

export async function readWidgets() {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM settings WHERE key='widgets'");
  return parseSettings(row?.value);
}

export async function saveWidgets(settings: WidgetSettings) {
  const db = await getDatabase();
  await db.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('widgets', ?)", JSON.stringify(settings));
}

export async function widgetDetail(deck: string, id: string) {
  const db = await getDatabase();
  return db.getFirstAsync<{ text: string; translation: string; reading: string | null; language: string }>(
    `SELECT v.text, v.translation, v.reading, d.target_language AS language ${activeWidgetCards} AND v.id = ?`, deck, id);
}

export async function widgetWords(deck: string, anchor: string, settings: WidgetSettings) {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    more: number; id: string; text: string; translation: string; example: string | null; meaning: string | null;
    start: number | null; end: number | null;
  }>(widgetWordsSql, deck, anchor, anchor);
  const words = rows.map(({ id, text, translation, example, meaning, start, end }) => {
    const highlight = example && start !== null && end !== null && start >= 0 && end <= example.length && end > start
      ? example.slice(start, end) : undefined;
    return { id, text, translation, example: example ?? undefined, meaning: meaning ?? undefined, highlight };
  });
  const more = rows[0]?.more === 1;
  const reserve = more && settings.lock && settings.fitLock
    ? await db.getAllAsync<{ id: string; text: string; translation: string }>(
        widgetReserveSql, Number(settings.translate), deck, Number(settings.translate))
    : undefined;
  return { words, more, reserve };
}
