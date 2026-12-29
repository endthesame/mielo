import { importWordKey, pairKey, MAX_IMPORT_ROWS } from '../import-row';
import type { TextObservation } from './ocr';

export type Candidate = {
  id: number;
  text: string;
  source: string;
  selected: boolean;
  translation?: string;
  uncertain?: boolean;
};

export type PhotoReview = {
  rows: Candidate[];
  source: string;
  ambiguous: boolean;
  hasMore?: boolean;
};

export function cleanPhrase(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

const hangul = /\p{Script=Hangul}/u;

function extractPhrase(source: string) {
  const line = source.normalize('NFC').trim()
    .replace(/^(?:[•●▪◦◆·※①-⑳]|[-–—]\s+|\(\d{1,3}\)|\d{1,3}[.)](?!\d))\s*/u, '');
  const [first, ...rest] = line.split(/\s+[-–—=]\s+|[\t|]|:\s+/u);
  const phrase = cleanPhrase(first);
  if (!hangul.test(phrase) || rest.some(part => hangul.test(part))) return '';
  // Keep prose, section titles and uncertain bilingual lines available in the source.
  if (/^(?:어휘|단어|새 단어|새로운 단어|표현|단어와 표현|뜻|예문|제\s*\d+\s*과)$/u.test(phrase)) return '';
  if (/[.!?。？！]$|[가-힣]\s+[a-z]{2,}(?:\s|$)|\p{Script=Cyrillic}/u.test(phrase)) return '';
  if (phrase.split(' ').length > 8) return '';
  return phrase;
}

function sameBand(a: TextObservation, b: TextObservation) {
  const first = a.bounds;
  const second = b.bounds;
  const overlap = Math.min(first.y + first.height, second.y + second.height) - second.y;
  return overlap > Math.min(first.height, second.height) / 2;
}

export function preparePhotoReview(observations: TextObservation[]): PhotoReview {
  const ordered = [...observations].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
  const source = ordered.map(item => item.text).join('\n');
  const words = ordered.filter(item => hangul.test(item.text));
  // Separate Korean observations on the same baseline may be columns or fragments.
  if (words.some((item, index) => index > 0 && sameBand(words[index - 1], item))) {
    return { source, ambiguous: true, rows: [] };
  }

  const seen = new Set<string>();
  const rows: Candidate[] = [];
  for (const word of words) {
    for (const line of word.text.split(/\r?\n/)) {
      const text = extractPhrase(line);
      const key = importWordKey(text);
      if (!text || seen.has(key)) continue;
      if (rows.length >= MAX_IMPORT_ROWS) return { source, rows, ambiguous: false };
      seen.add(key);
      rows.push({ id: rows.length, text, source: line, selected: true });
    }
  }
  return { source, rows, ambiguous: false };
}

export function checkCandidates<T extends Pick<Candidate, 'text' | 'selected' | 'translation'>>(
  rows: T[], existing: Set<string>, draft?: Set<string>, language = 'ko',
) {
  const selected = new Set<string>();
  return rows.map(row => {
    const text = cleanPhrase(row.text);
    const key = pairKey({ text, translation: row.translation ?? '' });
    let issue: 'empty' | 'language' | 'deck' | 'draft' | 'duplicate' | undefined;
    if (!/[\p{L}\p{N}]/u.test(text)) issue = 'empty';
    else if (['ko', 'kor'].includes(language) && !hangul.test(text)) issue = 'language';
    else if (existing.has(key)) issue = 'deck';
    else if (draft?.has(key)) issue = 'draft';
    else if (selected.has(key)) issue = 'duplicate';
    const checked = row.selected && !issue;
    if (checked) selected.add(key);
    return { ...row, issue, checked };
  });
}

// Persist the visible selection so unchecking a word cannot select a hidden duplicate.
export function applySelection<T extends Pick<Candidate, 'text' | 'selected' | 'translation'>>(
  rows: T[], existing: Set<string>, draft?: Set<string>, language = 'ko',
): T[] {
  const checked = checkCandidates(rows, existing, draft, language);
  return rows.map((row, index) => checked[index].issue === 'duplicate' && row.selected
    ? { ...row, selected: false }
    : row);
}
