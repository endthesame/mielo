import { useLocalSearchParams } from 'expo-router';
import { parseStart } from '../review/study-load';
import { useCallback, useMemo } from 'react';
import ClozeScreen from '../cloze/cloze-screen';
import { loadClozeContent } from '../cloze/cloze-content';
import type { ClozeMode } from '../cloze/cloze-round';
import { clozePreference } from '../cloze/cloze-preferences';
import { createClozeRound } from '../cloze/cloze-study';
import type { Deck } from '../decks/deck';
import QuizScreen from '../quiz/quiz-screen';
import type { QuizMode } from '../quiz/quiz';
import { vocabularyRepository } from '../database/vocabulary-repository';
import ReviewScreen from '../review/ReviewScreen';
import { reviewRepository } from '../review/review-repository';
import type { StudyMode } from './study-scope';

type Props = {
  decks: readonly Deck[];
  mode: StudyMode;
  title: string;
  onBack: () => void;
  onReviewClose?: () => void;
  clozeMode?: ClozeMode;
  quizMode?: QuizMode;
  onQuizModeChange?: (mode: QuizMode) => void;
  grouped?: boolean;
};

export default function StudySessionScreen({ decks, mode, title, onBack, onReviewClose, clozeMode, quizMode, onQuizModeChange, grouped }: Props) {
  const { start } = useLocalSearchParams<{ start?: string }>();
  const deckIds = useMemo(() => decks.map((deck) => deck.id), [decks]);
  const loadQuestions = useCallback(async () => {
    const [content, format] = await Promise.all([
      loadClozeContent(deckIds),
      clozeMode ?? clozePreference.read(deckIds[0]).catch(() => 'choice' as const),
    ]);
    return createClozeRound(decks, content, format);
  }, [decks, deckIds, clozeMode]);
  if (mode === 'quiz') return <QuizScreen deckIds={deckIds} loadCards={reviewRepository.getPracticeCards}
    preferenceDeckId={grouped ? undefined : deckIds[0]} initialMode={quizMode} onModeChange={onQuizModeChange} />;
  if (mode === 'cloze') return <ClozeScreen loadQuestions={loadQuestions} onBack={onBack} grouped={grouped} />;
  return <ReviewScreen key={JSON.stringify(deckIds)} initialStart={parseStart(start)} deckIds={deckIds} title={title} mode={mode} repository={reviewRepository} vocabulary={vocabularyRepository} onClose={onReviewClose} />;
}
