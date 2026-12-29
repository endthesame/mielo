import { ImportIndex, pairKey, MAX_IMPORT_ROWS, type ImportRow } from '../import-row';
import { checkCandidates, cleanPhrase, type Candidate } from './candidates';

export type DraftWord = Omit<Candidate, 'source'> & {
  separate?: boolean;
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

export function checkPhotoFragment(text: string, draft: DraftWord[]) {
  if (draft.length >= MAX_IMPORT_ROWS) return 'limit';
  const pending = new Set(draft.map(pairKey));
  return checkCandidates([{ text, selected: true }], new Set(), pending)[0].issue;
}

export function prepareDraft(draft: DraftWord[], existing: ImportIndex, language = 'ko') {
  const seen = new ImportIndex([], existing);
  const rows = checkCandidates(draft, new Set(), undefined, language).map(row => {
    const match = row.checked && row.translation.trim()
      ? seen.add({ text: cleanPhrase(row.text), translation: row.translation }) : undefined;
    const issue = match?.duplicate ? 'deck' as const : row.issue;
    return { ...row, issue, checked: row.selected && !issue, previous: match?.previous };
  });
  const ready: ImportRow[] = [];
  const remaining: DraftWord[] = [];
  rows.forEach((row, index) => {
    const translation = row.translation.trim();
    if (translation && row.selected && (row.issue === 'duplicate' || row.issue === 'deck')) return;
    if (!row.checked || !translation || (row.previous && !row.separate)) {
      remaining.push(draft[index]);
      return;
    }
    ready.push({
      ...(row.previous ? { separate: true } : {}),
      ...(row.example?.text.trim() && !row.needsReview ? { example: row.example } : {}),
      line: index + 1, text: cleanPhrase(row.text), translation, reading: '', meaningNote: '',
    });
  });
  return { rows, ready, remaining };
}
