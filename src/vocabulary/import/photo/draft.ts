import type { ImportRow } from '../import-row';
import { checkCandidates, cleanPhrase, type Candidate } from './candidates';

export type DraftWord = Omit<Candidate, 'source'> & { translation: string };

export function appendWords(draft: DraftWord[], words: string[]): DraftWord[] {
  const firstId = (draft.at(-1)?.id ?? -1) + 1;
  return draft.concat(words.map((text, index) => ({
    id: firstId + index, text: cleanPhrase(text), translation: '', selected: true,
  })));
}

export function prepareDraft(draft: DraftWord[], existing: Set<string>) {
  const rows = checkCandidates(draft, existing);
  const ready: ImportRow[] = [];
  const remaining: DraftWord[] = [];
  rows.forEach((row, index) => {
    const translation = row.translation.trim();
    if (!row.checked || !translation) {
      remaining.push(draft[index]);
      return;
    }
    ready.push({
      line: index + 1, text: cleanPhrase(row.text), translation, reading: '', meaningNote: '',
    });
  });
  return { rows, ready, remaining };
}
