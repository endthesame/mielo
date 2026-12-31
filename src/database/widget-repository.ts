import { createGapMatcher } from '../cloze/cloze-gap';
import { activeWidgetCards, widgetReserveSql, widgetWordsSql } from './widget-queries';
import { boundedWord, parseSettings, reserveModes, type WidgetSettings, type WidgetWord } from '../widgets/rotation';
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
    more: number; language: string; id: string; text: string; translation: string; example: string | null; meaning: string | null;
    start: number | null; end: number | null;
  }>(widgetWordsSql, deck, anchor, anchor);
  const matcher = rows.length ? createGapMatcher(rows[0].language) : null;
  const words = rows.map(({ id, text, translation, example, meaning, start, end }) => {
    const exact = example && start === null && matcher?.find(example, text, 'automatic');
    const highlight = example && start !== null && end !== null && start >= 0 && end <= example.length && end > start
      ? example.slice(start, end) : example && exact ? example.slice(exact.start, exact.end) : undefined;
    return boundedWord({ id, text, translation, example: example ?? undefined, meaning: meaning ?? undefined, highlight });
  });
  const more = rows[0]?.more === 1;
  const reserve = new Map<string, WidgetWord>();
  if (more) {
    // At most two shortlists: short terms and short pairs. Keep translations
    // when an entry qualifies for both, regardless of the order of the queries.
    for (const translate of reserveModes(settings)) {
      const candidates = await db.getAllAsync<WidgetWord>(
        widgetReserveSql, Number(translate), deck, Number(translate));
      for (const word of candidates) {
        if (translate || !reserve.has(word.id)) reserve.set(word.id, boundedWord(word));
      }
    }
  }
  return { words, more, reserve: reserve.size ? [...reserve.values()] : undefined };
}
