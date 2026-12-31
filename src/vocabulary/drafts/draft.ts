import { isManagedImageName } from '../../media/image-name';
import type { CardImage } from '../card-materials';
import type { Blank, Example } from '../example';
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
  examples?: Example[];
  image?: CardImage | null;
  machine: boolean;
  revision: number;
  translatedBy?: string;
};

export type DraftContent =
  | { source: 'manual'; rows: ManualRow[] }
  | { source: 'photo' | 'generated'; rows: DraftWord[] };

export type CardDraft = DraftContent & { pair: TranslationPair };

export function hasContent(row: ManualRow) {
  return !!row.image || !!row.examples?.some(e => e.text.trim() || e.translation?.trim()) ||
    [row.text, row.translation, row.reading, row.meaningNote, row.alternatives].some(value => value.trim());
}

export function nextRowId(rows: { id: number }[]) {
  return rows.reduce((next, row) => Math.max(next, row.id + 1), 0);
}

function validBlank(example: Partial<Blank> & { text: string }) {
  const { gap, gapMode, grammar } = example;
  if (gapMode != null && !['auto', 'manual', 'suggested', 'analyzed', 'reading'].includes(gapMode)) return false;
  if (grammar != null && typeof grammar !== 'string') return false;
  return gap == null || (Number.isInteger(gap.start) && Number.isInteger(gap.end) &&
    gap.start >= 0 && gap.end > gap.start && gap.end <= example.text.trim().length);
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
        (!manual && row.sentence !== undefined && typeof row.sentence !== 'string') ||
        (row.example && (typeof row.example.text !== 'string' || typeof row.example.translation !== 'string' || !validBlank(row.example)))) {
      throw new Error('Invalid draft row');
    }
    // Restored translations must not be undone by a new translator job after restart.
    if (row.translatedBy) row.translatedBy = 'restored';
    if (manual && row.image != null && (!isManagedImageName(row.image.name) ||
      (row.image.mimeType !== undefined && typeof row.image.mimeType !== 'string'))) throw new Error('Invalid draft image');
    if (manual && row.examples !== undefined && (!Array.isArray(row.examples) ||
      row.examples.some((e: Example) => !e || typeof e.id !== 'string' || typeof e.text !== 'string' ||
        (e.translation !== null && typeof e.translation !== 'string') || e.corpus ||
        !validBlank(e)))) {
      throw new Error('Invalid draft examples');
    }
    ids.add(row.id);
  }
  return draft;
}
