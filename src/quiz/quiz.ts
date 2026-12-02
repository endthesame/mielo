import { normalizeAnswer } from '../review/evaluate-answer';
import type { ReviewCard } from '../review/review';

export type QuizDirection = 'word-to-translation' | 'translation-to-word';
export type QuizMode = QuizDirection | 'mixed';

type Choice = { key: string; label: string };
type Draft = { card: ReviewCard; prompt: string; answer: Choice; blocked: ReadonlySet<string> };
type DirectionPool = { questions: Map<string, Draft>; options: Choice[] };
export type QuizPool = Record<QuizDirection, DirectionPool>;

export type QuizQuestion = {
  card: ReviewCard;
  direction: QuizDirection;
  prompt: string;
  answerKey: string;
  options: Choice[];
};

function answerKey(text: string): string {
  return normalizeAnswer(text) || text.normalize('NFKC').trim();
}

function shuffle<T>(values: Iterable<T>): T[] {
  const result = Array.from(values);
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function addKeys(index: Map<string, Set<string>>, key: string, values: readonly string[]) {
  const keys = index.get(key) ?? new Set<string>();
  for (const value of values) keys.add(value);
  index.set(key, keys);
}

export function prepareQuiz(cards: readonly ReviewCard[]): QuizPool {
  const translations = new Map<string, Choice>();
  const words = new Map<string, Choice>();
  const translationsByWord = new Map<string, Set<string>>();
  const wordsByTranslation = new Map<string, Set<string>>();
  const pairs: { card: ReviewCard; word: Choice; translation: Choice }[] = [];

  for (const card of cards) {
    const word = { key: answerKey(card.text), label: card.text };
    const translation = { key: answerKey(card.translation), label: card.translation };
    if (!word.key || !translation.key) continue;

    const alternatives: string[] = JSON.parse(card.acceptedAnswers);
    const forms = [word.key, ...[card.reading, ...alternatives].map((form) => answerKey(form ?? '')).filter(Boolean)];
    for (const form of forms) addKeys(translationsByWord, form, [translation.key]);
    addKeys(wordsByTranslation, translation.key, forms);
    words.set(word.key, word);
    translations.set(translation.key, translation);
    pairs.push({ card, word, translation });
  }

  const forward: DirectionPool = { options: [...translations.values()], questions: new Map() };
  const reverse: DirectionPool = { options: [...words.values()], questions: new Map() };
  for (const { card, word, translation } of pairs) {
    const blockedTranslations = translationsByWord.get(word.key)!;
    if (forward.options.some((option) => !blockedTranslations.has(option.key))) {
      forward.questions.set(card.cardId, { card, prompt: word.label, answer: translation, blocked: blockedTranslations });
    }
    const blockedWords = wordsByTranslation.get(translation.key)!;
    if (reverse.options.some((option) => !blockedWords.has(option.key))) {
      reverse.questions.set(card.cardId, { card, prompt: translation.label, answer: word, blocked: blockedWords });
    }
  }

  return { 'word-to-translation': forward, 'translation-to-word': reverse };
}

export function canStartQuiz(pool: QuizPool, mode: QuizMode): boolean {
  if (mode === 'mixed') return canStartQuiz(pool, 'word-to-translation') || canStartQuiz(pool, 'translation-to-word');
  return pool[mode].questions.size > 0;
}

function makeQuestion(pool: QuizPool, direction: QuizDirection, draft: Draft): QuizQuestion {
  const distractors = shuffle(pool[direction].options.filter((option) => !draft.blocked.has(option.key))).slice(0, 3);
  return {
    card: draft.card,
    direction,
    prompt: draft.prompt,
    answerKey: draft.answer.key,
    options: shuffle([draft.answer, ...distractors]),
  };
}

export function startQuizRound(pool: QuizPool, mode: QuizMode): QuizQuestion[] {
  if (mode !== 'mixed') {
    return shuffle(pool[mode].questions.values()).slice(0, 20).map((draft) => makeQuestion(pool, mode, draft));
  }

  const forward = pool['word-to-translation'].questions;
  const reverse = pool['translation-to-word'].questions;
  const ids = shuffle(new Set([...forward.keys(), ...reverse.keys()])).slice(0, 20);
  let forwardCount = 0;
  let reverseCount = 0;
  return ids.map((id) => {
    const word = forward.get(id);
    const translation = reverse.get(id);
    if (word && (!translation || forwardCount < reverseCount || (forwardCount === reverseCount && Math.random() < 0.5))) {
      forwardCount++;
      return makeQuestion(pool, 'word-to-translation', word);
    }
    reverseCount++;
    return makeQuestion(pool, 'translation-to-word', translation!);
  });
}

export function repeatQuizQuestions(pool: QuizPool, missed: readonly QuizQuestion[]): QuizQuestion[] {
  return shuffle(missed).map((question) => makeQuestion(
    pool, question.direction, pool[question.direction].questions.get(question.card.cardId)!,
  ));
}
