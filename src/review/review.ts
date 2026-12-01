import type { Grade } from 'ts-fsrs';

export type ReviewMode = 'spaced' | 'practice';

export type ReviewCard = {
  cardId: string;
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
  getDueCards(deckId: string, now: Date): Promise<DueCard[]>;
  getPracticeCards(deckId: string): Promise<ReviewCard[]>;
  submitReview(card: DueCard, rating: Grade, now: Date): Promise<void>;
}
