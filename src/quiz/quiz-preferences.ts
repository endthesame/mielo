import type { Message } from '../i18n/messages';
import { deckPreference } from '../practice/deck-preference';
import type { QuizMode } from './quiz';

export const defaultQuizMode: QuizMode = 'mixed';

export const quizModes = [
  { key: 'word-to-translation', label: "Word → translation" },
  { key: 'translation-to-word', label: "Translation → word" },
  { key: 'mixed', label: "Mixed" },
] as const satisfies readonly { key: QuizMode; label: Message }[];

export const quizPreference = deckPreference<QuizMode>('quiz_direction', quizModes, defaultQuizMode);
export const { read: getQuizMode, write: setQuizMode } = quizPreference;
