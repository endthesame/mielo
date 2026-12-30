import type { MaterialChanges } from '../vocabulary/card-materials';
import type { VocabularyItem } from '../vocabulary/vocabulary';
import type { ReviewCard, SpacedRound } from './review';

export type ReviewSession =
  | ({ mode: 'spaced' } & SpacedRound)
  | { mode: 'practice'; cards: ReviewCard[] };

export function editSession(session: ReviewSession, word: VocabularyItem, changes: MaterialChanges): ReviewSession {
  const fields = {
    text: word.text,
    translation: word.translation,
    reading: word.reading,
    meaningNote: word.meaningNote,
    acceptedAnswers: JSON.stringify(word.acceptedAnswers),
    ...(changes.image !== undefined && { imageName: changes.image?.name ?? null }),
    ...(changes.examples?.length && { exampleWordId: word.id }),
  };
  const patch = <T extends ReviewCard>(card: T) =>
    card.vocabularyId === word.id ? { ...card, ...fields } : card;
  return session.mode === 'spaced'
    ? { ...session, cards: session.cards.map(patch) }
    : { mode: 'practice', cards: session.cards.map(patch) };
}

export function needsNewAttempt(before: ReviewCard, after: ReviewCard) {
  if (before.text !== after.text || before.translation !== after.translation ||
      before.reading !== after.reading || before.imageName !== after.imageName) return true;
  const answers = (card: ReviewCard) => new Set<string>(JSON.parse(card.acceptedAnswers));
  const previous = answers(before);
  const next = answers(after);
  return previous.size !== next.size || [...previous].some(answer => !next.has(answer));
}
