import { resetExampleWord } from '../../card-materials';
import type { DraftWord } from './draft';

export function editDraftWord(row: DraftWord, patch: { text: string } | { translation: string }): DraftWord {
  const translation = 'translation' in patch ? patch.translation : row.translatedBy ? '' : row.translation;
  const changed = 'text' in patch && patch.text.trim() !== row.text.trim();
  const example = changed && row.example ? resetExampleWord(row.example) : row.example;
  // Adding a gloss does not change a sentence the learner explicitly chose.
  const review = example && (changed || example.ai !== false);
  return { ...row, ...patch, ...(changed ? { sentence: undefined } : {}), separate: undefined,
    ...(review ? { example, needsReview: true } : {}),
    translation, translatedBy: undefined, revision: (row.revision ?? 0) + 1 };
}

export function canTranslateDraftWord(row: DraftWord & { checked: boolean }): boolean {
  return row.checked && !row.translation.trim();
}

export function applyDraftTranslations(
  draft: DraftWord[], originals: ReadonlyMap<number, DraftWord>, translated: ReadonlyMap<number, string>, operation: string,
): DraftWord[] {
  let changed = false;
  const next = draft.map(row => {
    const original = originals.get(row.id);
    const translation = translated.get(row.id)?.trim();
    if (!translation || !original || row.revision !== original.revision || row.text !== original.text || row.translation.trim()) return row;
    changed = true;
    return { ...row, translation, translatedBy: operation };
  });
  return changed ? next : draft;
}

export function undoDraftTranslations(draft: DraftWord[], operation: string): DraftWord[] {
  return draft.map(row => row.translatedBy === operation ? editDraftWord(row, { translation: '' }) : row);
}
