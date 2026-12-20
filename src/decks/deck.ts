export type Deck = {
  id: string;
  name: string;
  targetLanguage: string;
  translationLanguage: string;
  folderId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type NewDeck = {
  name: string;
  targetLanguage: string;
  translationLanguage: string;
  folderId?: string | null;
};

export interface DeckRepository {
  getById(id: string): Promise<Deck | null>;
  list(): Promise<Deck[]>;
  create(input: NewDeck): Promise<Deck>;
  rename(id: string, name: string, folderId?: string | null): Promise<Deck>;
  moveToFolder(ids: readonly string[], folderId: string | null): Promise<void>;
  remove(id: string): Promise<void>;
  countDue(id: string, now: Date): Promise<number>;
  countWords(id: string): Promise<number>;
}
