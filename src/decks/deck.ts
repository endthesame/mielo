import type { QueueCounts } from '../review/study-load';
import type { DeckColor } from './deck-palette';

export type Deck = {
  id: string;
  name: string;
  color?: DeckColor | null;
  targetLanguage: string;
  translationLanguage: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type NewDeck = {
  name: string;
  color?: DeckColor | null;
  targetLanguage: string;
  translationLanguage: string;
  folderId?: string | null;
};

export type DeckStats = QueueCounts & { id: string; words: number; progress: number | null };

export interface DeckRepository {
  getById(id: string): Promise<Deck | null>;
  list(): Promise<Deck[]>;
  create(input: NewDeck): Promise<Deck>;
  update(id: string, input: Omit<NewDeck, 'targetLanguage'>): Promise<Deck>;
  moveToFolder(ids: readonly string[], folderId: string | null): Promise<void>;
  remove(id: string): Promise<void>;
  listCounts(now: Date): Promise<DeckStats[]>;
  getCounts(id: string, now: Date): Promise<DeckStats | null>;
  countDue(id: string, now: Date): Promise<number>;
  countWords(id: string): Promise<number>;
}
