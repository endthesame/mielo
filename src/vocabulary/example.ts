import type { ClozeGap } from '../cloze/cloze-gap';

export type Example = {
  id: string;
  text: string;
  translation: string | null;
  gap: ClozeGap | null;
  ai?: boolean;
  corpus?: {
    source: string;
    translationOriginal: boolean | null;
    highlight: ClozeGap | null;
    grammar: string | null;
  };
};
export type DeckExample = Example & { wordId: string };
