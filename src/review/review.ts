import type { Grade } from 'ts-fsrs';

export type ReviewMode = 'spaced' | 'practice';

export type ReviewCard = {
  cardId: string;
  deckId: string;
  deckName: string;
  targetLanguage: string;
  translationLanguage: string;
  text: string;
  translation: string;
  reading: string | null;
  meaningNote: string | null;
  example: string | null;
  imageName: string | null;
  acceptedAnswers: string;
};

export type DueCard = ReviewCard & { stateJson: string };

export interface ReviewRepository {
  getDueCards(deckIds: readonly string[], now: Date): Promise<DueCard[]>;
  getPracticeCards(deckIds: readonly string[]): Promise<ReviewCard[]>;
  getSpeechVocabulary(deckIds: readonly string[], language: string): Promise<string[]>;
  submitReview(card: DueCard, rating: Grade, now: Date): Promise<void>;
}
