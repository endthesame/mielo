import { normalizeAnswer } from '../review/evaluate-answer';
import type { ReviewCard } from '../review/review';
import { randomOrder, shuffle } from '../practice/shuffle';

export type QuizDirection = 'word-to-translation' | 'translation-to-word';
export type QuizMode = QuizDirection | 'mixed';

type Choice = { key: string; label: string };
type Draft = { card: ReviewCard; prompt: string; answer: Choice; blocked: ReadonlySet<string>; options: Choice[] };
type DirectionPool = { questions: Map<string, Draft> };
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

function addKeys(index: Map<string, Set<string>>, key: string, values: readonly string[]) {
  const keys = index.get(key) ?? new Set<string>();
  for (const value of values) keys.add(value);
  index.set(key, keys);
}

function prepareLanguagePair(cards: readonly ReviewCard[], pool: QuizPool) {
  const translations = new Map<string, Choice>();
  const words = new Map<string, Choice>();
  const meanings = new Map<string, Set<string>>();
  const translationsByWord = new Map<string, Set<string>>();
  const wordsByTranslation = new Map<string, Set<string>>();
  const pairs: { card: ReviewCard; word: Choice; translation: Choice }[] = [];

  for (const card of cards) {
    const word = { key: answerKey(card.text), label: card.text };
    const translation = { key: answerKey(card.translation), label: card.translation };
    if (!word.key || !translation.key) continue;

    const alternatives: string[] = JSON.parse(card.acceptedAnswers);
    const forms = [word.key, ...[card.reading, ...alternatives].map((form) => answerKey(form ?? '')).filter(Boolean)];
    addKeys(meanings, word.key, [translation.key]);
    for (const form of forms) addKeys(translationsByWord, form, [translation.key]);
    addKeys(wordsByTranslation, translation.key, forms);
    words.set(word.key, word);
    translations.set(translation.key, translation);
    pairs.push({ card, word, translation });
  }

  const forwardOptions = [...translations.values()];
  const reverseOptions = [...words.values()];
  const forward = pool['word-to-translation'].questions;
  const reverse = pool['translation-to-word'].questions;
  for (const { card, word, translation } of pairs) {
    const blockedTranslations = translationsByWord.get(word.key)!;
    if (meanings.get(word.key)!.size === 1 && forwardOptions.some((option) => !blockedTranslations.has(option.key))) {
      forward.set(card.cardId, { card, prompt: word.label, answer: translation, blocked: blockedTranslations, options: forwardOptions });
    }
    const blockedWords = wordsByTranslation.get(translation.key)!;
    if (reverseOptions.some((option) => !blockedWords.has(option.key))) {
      reverse.set(card.cardId, { card, prompt: translation.label, answer: word, blocked: blockedWords, options: reverseOptions });
    }
  }

}

export function prepareQuiz(cards: readonly ReviewCard[]): QuizPool {
  const languagePairs = new Map<string, ReviewCard[]>();
  for (const card of cards) {
    const key = JSON.stringify([card.targetLanguage, card.translationLanguage]);
    const group = languagePairs.get(key) ?? [];
    group.push(card);
    languagePairs.set(key, group);
  }
  const pool = { 'word-to-translation': { questions: new Map<string, Draft>() }, 'translation-to-word': { questions: new Map<string, Draft>() } };
  for (const group of languagePairs.values()) prepareLanguagePair(group, pool);
  return pool;
}

export function canStartQuiz(pool: QuizPool, mode: QuizMode): boolean {
  if (mode === 'mixed') return canStartQuiz(pool, 'word-to-translation') || canStartQuiz(pool, 'translation-to-word');
  return pool[mode].questions.size > 0;
}

function makeQuestion(direction: QuizDirection, draft: Draft): QuizQuestion {
  const distractors: Choice[] = [];
  for (const option of randomOrder(draft.options)) {
    if (draft.blocked.has(option.key)) continue;
    distractors.push(option);
    if (distractors.length === 3) break;
  }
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
    return shuffle(pool[mode].questions.values()).slice(0, 20).map((draft) => makeQuestion(mode, draft));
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
      return makeQuestion('word-to-translation', word);
    }
    reverseCount++;
    return makeQuestion('translation-to-word', translation!);
  });
}

export function repeatQuizQuestions(pool: QuizPool, missed: readonly QuizQuestion[]): QuizQuestion[] {
  return shuffle(missed).map((question) => makeQuestion(
    question.direction, pool[question.direction].questions.get(question.card.cardId)!,
  ));
}
