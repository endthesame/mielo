import { createGapMatcher } from './cloze-gap';
import type { ClozeQuestion } from './cloze-round';

type CompareForms = (language: string, expected: string, actual: string) => Promise<boolean>;
export type ClozeAnswer =
  | { via: 'choice' | 'hint'; key: string; result: 'correct' | 'incorrect' }
  | { via: 'typed'; text: string; result: 'correct' | 'form' | 'different' }
  | { via: 'reveal'; result: 'revealed' };

export async function checkClozeInput(
  question: Pick<ClozeQuestion, 'language' | 'answer' | 'answerKey'>,
  input: string, compare: CompareForms,
): Promise<ClozeAnswer> {
  const text = input.trim();
  const { language, answer, answerKey } = question;
  if (createGapMatcher(language).key(text) === answerKey) return { via: 'typed', text, result: 'correct' };
  const same = await compare(language, answer, text);
  return { via: 'typed', text, result: same ? 'form' : 'different' };
}

export function summarizeCloze(answers: readonly ClozeAnswer[]) {
  const counts = { correct: 0, independent: 0, hinted: 0, revealed: 0 };
  for (const answer of answers) {
    if (answer.result === 'correct') {
      counts.correct++;
      if (answer.via === 'typed') counts.independent++;
      if (answer.via === 'hint') counts.hinted++;
    }
    if (answer.via === 'reveal') counts.revealed++;
  }
  return counts;
}
