import { createGapMatcher, splitGap } from '../cloze/cloze-gap';
import type { Example } from '../vocabulary/example';

export function initialExample(items: readonly Example[], previousId?: string) {
  if (!items.length) return null;
  const saved = items.findIndex(item => item.id === previousId);
  return saved >= 0 ? saved : Math.floor(Math.random() * items.length);
}

export function exampleParts(example: Example, word: string, language: string) {
  const { text } = example;
  const range = example.corpus?.highlight ?? example.gap ?? createGapMatcher(language).find(text, word, 'automatic');
  if (!range || !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
    range.start < 0 || range.end > text.length || range.start >= range.end) return null;
  return splitGap(text, range);
}
