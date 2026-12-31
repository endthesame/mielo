import type { ClozeMode } from '../cloze/cloze-round';
import type { QuizMode } from '../quiz/quiz';

export type StudyMode = 'spaced' | 'practice' | 'quiz' | 'cloze';
export type StudyScope =
  | { type: 'folder'; folderId: string; deckIds: string[] }
  | { type: 'custom'; deckIds: string[] };

export type StudyDraft = { scope: StudyScope; quizMode: QuizMode; clozeMode: ClozeMode };

export function parseStudyMode(mode: unknown): StudyMode | null {
  return mode === 'spaced' || mode === 'practice' || mode === 'quiz' || mode === 'cloze' ? mode : null;
}
