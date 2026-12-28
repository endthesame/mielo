import { importWordKey, MAX_IMPORT_ROWS, type ImportRow } from '../import-row';
import { checkCandidates, cleanPhrase, type Candidate } from './candidates';

export type DraftWord = Omit<Candidate, 'source'> & {
  translation: string;
  example?: { text: string; translation: string };
  needsReview?: boolean;
  revision?: number;
  translatedBy?: string;
};

export function appendWords(draft: DraftWord[], words: string[], firstId: number): DraftWord[] {
  return draft.concat(words.map((text, index) => ({
    id: firstId + index, text: cleanPhrase(text), translation: '', selected: true,
  })));
}

export function checkPhotoFragment(text: string, existingWords: string[], draft: DraftWord[]) {
  if (draft.length >= MAX_IMPORT_ROWS) return 'limit';
  const existing = new Set(existingWords.map(importWordKey));
  const pending = new Set(draft.map(word => importWordKey(word.text)));
  return checkCandidates([{ text, selected: true }], existing, pending)[0].issue;
}

export function prepareDraft(draft: DraftWord[], existing: Set<string>, language = 'ko') {
  const rows = checkCandidates(draft, existing, undefined, language);
  const ready: ImportRow[] = [];
  const remaining: DraftWord[] = [];
  rows.forEach((row, index) => {
    const translation = row.translation.trim();
    if (!row.checked || !translation) {
      remaining.push(draft[index]);
      return;
    }
    ready.push({
      ...(row.example?.text.trim() && !row.needsReview ? { example: row.example } : {}),
      line: index + 1, text: cleanPhrase(row.text), translation, reading: '', meaningNote: '',
    });
  });
  return { rows, ready, remaining };
}
