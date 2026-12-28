import type { ImportRow } from './import/import-row';

export type VocabularyItem = {
  id: string;
  deckId: string;
  text: string;
  translation: string;
  reading: string | null;
  meaningNote: string | null;
  acceptedAnswers: string[];
  createdAt: string;
  updatedAt: string;
};

export type NewVocabularyItem = Pick<VocabularyItem, 'deckId' | 'text' | 'translation'> & {
  reading?: string;
  meaningNote?: string;
  acceptedAnswers?: string[];
};
export type UpdateVocabularyItem = Omit<NewVocabularyItem, 'deckId'>;

export interface VocabularyRepository {
  listByDeck(deckId: string): Promise<VocabularyItem[]>;
  // The word, card, and initial review state are saved together.
  createMany(deckId: string, inputs: UpdateVocabularyItem[]): Promise<VocabularyItem[]>;
  update(id: string, input: UpdateVocabularyItem): Promise<VocabularyItem>;
  remove(id: string): Promise<void>;
  importBatch(deckId: string, rows: ImportRow[], pair?: { source: string; target: string }): Promise<{ added: number; skipped: number }>;
}
