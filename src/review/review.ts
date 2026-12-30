import type { ReviewStart } from './study-load';
import type { Example } from '../vocabulary/example';
import type { Grade } from 'ts-fsrs';

export type ReviewMode = 'spaced' | 'practice';

export type ReviewCard = {
  cardId: string;
  vocabularyId: string;
  deckId: string;
  deckName: string;
  targetLanguage: string;
  translationLanguage: string;
  text: string;
  translation: string;
  reading: string | null;
  meaningNote: string | null;
  exampleWordId: string | null;
  imageName: string | null;
  acceptedAnswers: string;
};

export type DueCard = ReviewCard & { stateJson: string };

export type SpacedRound = { cards: DueCard[]; limited: boolean };

export interface ReviewRepository {
  getRound(deckIds: readonly string[], now: Date, start: ReviewStart): Promise<SpacedRound>;
  getPracticeCards(deckIds: readonly string[]): Promise<ReviewCard[]>;
  getExamples(wordId: string): Promise<Example[]>;
  getSpeechVocabulary(deckIds: readonly string[], language: string): Promise<string[]>;
  submitReview(card: DueCard, rating: Grade, now: Date): Promise<void>;
}
