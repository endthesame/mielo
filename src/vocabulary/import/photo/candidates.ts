import { pairKey, MAX_IMPORT_ROWS } from '../import-row';
import type { TextObservation, WordBox } from './ocr';

export type Candidate = {
  id: number;
  text: string;
  source: string;
  selected: boolean;
  translation?: string;
  uncertain?: boolean;
  sentence?: string;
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

const separator = /\s+[-–—=]\s+|[\t|]|:\s+/u;

// A single explicit separator is stronger evidence than nearby column positions.
function printedTranslation(line: string, language: string) {
  const parts = line.trim().split(separator);
  if (parts.length !== 2) return;
  const text = cleanPhrase(parts[1]);
  const code = language.toLowerCase().split(/[-_]/)[0];
  if (['ru', 'rus'].includes(code) && /^[а-яё][а-яё ,’'-]*$/iu.test(text)) return text;
  if (['en', 'eng'].includes(code) && /^[a-z][a-z ,’'-]*$/iu.test(text)) return text;
}

// Vision can read the cut edge of a checkbox as a digit. Keep isolated numbers
// and actual counters unless the same clipped prefix repeats across rows.
function clippedMarkers(lines: TextObservation[]) {
  const prefixes = new Map<string, TextObservation[]>();
  for (const line of lines) {
    const first = line.words?.[0];
    // Normalized boxes may round slightly above zero at the crop boundary.
    if (!first || first.x > 1e-6 || !/^\d$/u.test(first.text) ||
      !line.text.startsWith(first.text + ' ') || !hangul.test(line.text)) continue;
    const matches = prefixes.get(first.text) ?? [];
    matches.push(line);
    prefixes.set(first.text, matches);
  }
  return new Set([...prefixes.values()].filter(matches => matches.length > 1).flat());
}

type SelectableWord = WordBox & { line: number; sentence: string };
export function selectableWords(lines: TextObservation[]): SelectableWord[] {
  const markers = clippedMarkers(lines);
  return lines.flatMap((observation, line) => {
    const skip = markers.has(observation);
    const sentence = skip ? observation.text.slice(2) : observation.text;
    return (observation.words ?? []).slice(skip ? 1 : 0)
      .filter(word => /[\p{Script=Hangul}\p{N}]/u.test(word.text) ||
        (hangul.test(sentence) && /[a-z]/i.test(word.text)))
      .map(word => ({ ...word, line, sentence }));
  });
}

export function selectedSentence(boxes: SelectableWord[], ids: number[]) {
  const first = boxes[ids[0]];
  if (!first || ids.some((id, i) => id !== ids[0] + i || boxes[id]?.line !== first.line)) return;
  return first.sentence;
}

function extractPhrase(source: string) {
  const line = source.normalize('NFC').trim()
    .replace(/^(?:[•●▪◦◆·※①-⑳]|\)\s+|[-–—]\s+|\(\d{1,3}\)|\d{1,3}[.)](?!\d))\s*/u, '');
  const [first, ...rest] = line.split(separator);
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

export function preparePhotoReview(observations: TextObservation[], target = ''): PhotoReview {
  const ordered = [...observations].sort((a, b) => a.bounds.y - b.bounds.y || a.bounds.x - b.bounds.x);
  const source = ordered.map(item => item.text).join('\n');
  const words = ordered.filter(item => hangul.test(item.text));
  const markers = clippedMarkers(words);
  const ambiguous = new Set<TextObservation>();
  for (let i = 1; i < words.length; i++) {
    if (sameBand(words[i - 1], words[i])) {
      ambiguous.add(words[i - 1]);
      ambiguous.add(words[i]);
    }
  }

  const seen = new Set<string>();
  const rows: Candidate[] = [];
  for (const word of words) {
    for (const line of word.text.split(/\r?\n/)) {
      const text = extractPhrase(markers.has(word) ? line.slice(2) : line);
      if (!text) continue;
      const uncertain = ambiguous.has(word) || word.confidence < 0.5;
      const translation = uncertain ? undefined : printedTranslation(line, target);
      const key = pairKey({ text, translation: translation ?? '' });
      if (seen.has(key)) continue;
      if (rows.length >= MAX_IMPORT_ROWS) return { source, rows, ambiguous: !!ambiguous.size, hasMore: true };
      seen.add(key);
      rows.push({ id: rows.length, text, source: line, selected: !uncertain, uncertain, translation });
    }
  }
  return { source, rows, ambiguous: !!ambiguous.size };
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
