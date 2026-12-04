import type { ClozeGap } from '../cloze/cloze-gap';

export type Example = { id: string; text: string; translation: string | null; gap: ClozeGap | null };
export type DeckExample = Example & { wordId: string };
