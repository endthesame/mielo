import type { CardMaterials, MaterialChanges } from './card-materials';
import type { CardDraft } from './drafts/draft';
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

export type EditableWord = Pick<VocabularyItem, 'id' | 'text' | 'translation' | 'reading' | 'meaningNote' | 'acceptedAnswers'>;

export type NewVocabularyItem = Pick<VocabularyItem, 'deckId' | 'text' | 'translation'> & {
  reading?: string;
  meaningNote?: string;
  acceptedAnswers?: string[];
};
export type UpdateVocabularyItem = Omit<NewVocabularyItem, 'deckId'> & MaterialChanges;

export interface VocabularyRepository {
  subscribeToUpdates(listener: (word: VocabularyItem) => void): () => void;
  materials(wordId: string): Promise<CardMaterials>;
  draftCount(deckId: string): Promise<number>;
  readDraft(deckId: string): Promise<CardDraft | null>;
  writeDraft(deckId: string, draft: CardDraft | null): Promise<void>;
  listByDeck(deckId: string): Promise<VocabularyItem[]>;
  // The word, card, and initial review state are saved together.
  createMany(deckId: string, inputs: UpdateVocabularyItem[], remaining: CardDraft | null): Promise<VocabularyItem[]>;
  update(id: string, input: UpdateVocabularyItem): Promise<VocabularyItem>;
  remove(id: string): Promise<void>;
  importBatch(deckId: string, rows: ImportRow[], pair?: { source: string; target: string }, remaining?: CardDraft | null): Promise<{ added: number; skipped: number }>;
}
