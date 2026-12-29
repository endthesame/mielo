import type { TranslationPair } from '../../translation/engine';
import type { DraftWord } from '../import/photo/draft';

export type ManualRow = {
  id: number;
  text: string;
  translation: string;
  reading: string;
  meaningNote: string;
  alternatives: string;
  expanded: boolean;
  machine: boolean;
  revision: number;
  translatedBy?: string;
};

export type DraftContent =
  | { source: 'manual'; rows: ManualRow[] }
  | { source: 'photo' | 'generated'; rows: DraftWord[] };

export type CardDraft = DraftContent & { pair: TranslationPair };

export function hasContent(row: ManualRow) {
  return [row.text, row.translation, row.reading, row.meaningNote, row.alternatives].some(value => value.trim());
}

export function nextRowId(rows: { id: number }[]) {
  return rows.reduce((next, row) => Math.max(next, row.id + 1), 0);
}

export function decodeDraft(payload: string): CardDraft {
  const draft = JSON.parse(payload);
  const manual = draft?.source === 'manual';
  const ids = new Set<number>();
  if ((!manual && draft?.source !== 'photo' && draft?.source !== 'generated') ||
      typeof draft.pair?.source !== 'string' || typeof draft.pair?.target !== 'string' ||
      !Array.isArray(draft.rows) || !draft.rows.length) throw new Error('Invalid card draft');
  for (const row of draft.rows) {
    if (!Number.isSafeInteger(row?.id) || ids.has(row.id) ||
        typeof row.text !== 'string' || typeof row.translation !== 'string' ||
        (manual && ![row.reading, row.meaningNote, row.alternatives].every(value => typeof value === 'string')) ||
        (!manual && typeof row.selected !== 'boolean') ||
        (row.separate !== undefined && typeof row.separate !== 'boolean') ||
        (row.example && (typeof row.example.text !== 'string' || typeof row.example.translation !== 'string'))) {
      throw new Error('Invalid draft row');
    }
    // Restored translations must not be undone by a new translator job after restart.
    if (row.translatedBy) row.translatedBy = 'restored';
    ids.add(row.id);
  }
  return draft;
}
