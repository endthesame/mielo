// Offsets use UTF-16 code units, like String.slice and React Native text selection.
export type ClozeGap = { start: number; end: number };

function fold(part: string, language: string) {
  return /^\s+$/u.test(part) ? ' ' : part.normalize('NFC').toLocaleLowerCase(language).normalize('NFD').replace(/ς/g, 'σ');
}

function normalizedText(text: string, language: string) {
  let value = '';
  const starts: number[] = [];
  const ends: number[] = [];
  for (const match of text.matchAll(/\s+|[^\s\p{M}]\p{M}*|\p{M}+/gu)) {
    const part = fold(match[0], language);
    starts[value.length] = match.index;
    value += part;
    ends[value.length] = match.index + match[0].length;
  }
  return { value, starts, ends };
}

export function splitGap(text: string, { start, end }: ClozeGap) {
  return { before: text.slice(0, start), answer: text.slice(start, end), after: text.slice(end) };
}

export function createGapMatcher(language: string) {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(language, { granularity: 'word' }) : null;

  function key(text: string) {
    return normalizedText(text.trim(), language).value;
  }

  function* matches(text: string, fragment: string, mode: 'automatic' | 'manual'): Generator<ClozeGap> {
    const target = key(fragment);
    if (!/[\p{L}\p{N}]/u.test(target)) return;
    const { value, starts, ends } = normalizedText(text, language);
    const first = value.indexOf(target);
    if (first === -1) return;

    const wordStarts = new Set<number>();
    const wordEnds = new Set<number>();
    if (mode === 'automatic') {
      if (segmenter) {
        for (const part of segmenter.segment(text)) {
          if (!part.isWordLike) continue;
          wordStarts.add(part.index);
          wordEnds.add(part.index + part.segment.length);
        }
      } else {
        for (const part of text.matchAll(/[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*/gu)) {
          wordStarts.add(part.index);
          wordEnds.add(part.index + part[0].length);
        }
      }
    }

    for (let index = first; index !== -1; index = value.indexOf(target, index + 1)) {
      const start = starts[index];
      const end = ends[index + target.length];
      if (start === undefined || end === undefined) continue;
      if (mode === 'automatic' && (!wordStarts.has(start) || !wordEnds.has(end))) continue;
      yield { start, end };
    }
  }

  function find(text: string, fragment: string, mode: 'automatic' | 'manual') {
    const [gap, duplicate] = matches(text, fragment, mode);
    // A blank without any surrounding words cannot test understanding in context.
    return gap && !duplicate && /[\p{L}\p{N}]/u.test(text.slice(0, gap.start) + text.slice(gap.end)) ? gap : null;
  }

  function resolve(text: string, word: string, manualGap: ClozeGap | null) {
    if (!manualGap) return find(text, word, 'automatic');
    const { start, end } = manualGap;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > text.length || start >= end) return null;
    const match = find(text, text.slice(start, end), 'manual');
    if (match?.start !== start || match.end !== end) return null;
    for (const visible of matches(text, word, 'automatic')) {
      if (visible.end <= start || visible.start >= end) return null;
    }
    return match;
  }

  return { key, find, matches, resolve };
}
