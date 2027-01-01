import { createGapMatcher, splitGap, type ClozeGap } from '../cloze/cloze-gap';

export type Blank = {
  gap: ClozeGap | null;
  gapMode?: 'auto' | 'manual' | 'suggested' | 'analyzed' | 'reading';
  grammar?: string | null;
};

export type ExampleDraft = Partial<Blank> & { ai?: boolean; text: string; translation: string };

export type Example = Blank & {
  id: string;
  text: string;
  translation: string | null;
  ai?: boolean;
  corpus?: {
    source: string;
    translationOriginal: boolean | null;
    highlight: ClozeGap | null;
    grammar: string | null;
  };
};
export type DeckExample = Example & { wordId: string };

export function exampleParts(example: Example, word: string, language: string) {
  const text = example.text.trim();
  const range = example.corpus?.highlight ?? example.gap ??
    (example.gapMode === 'analyzed' ? null : createGapMatcher(language).find(text, word, 'automatic'));
  if (!range || !Number.isInteger(range.start) || !Number.isInteger(range.end) ||
    range.start < 0 || range.end > text.length || range.start >= range.end) return null;
  return splitGap(text, range);
}
