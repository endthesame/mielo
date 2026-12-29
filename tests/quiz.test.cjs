const assert = require('node:assert/strict');
const { test } = require('node:test');
const { prepareQuiz, startQuizRound, repeatQuizQuestions } = require('../src/quiz/quiz.ts');

function card(cardId, text, translation, alternatives = []) {
  return { cardId, text, translation, reading: null, acceptedAnswers: JSON.stringify(alternatives) };
}

test('mixed rounds use at most twenty unique cards and balance directions', () => {
  const pool = prepareQuiz(Array.from({ length: 30 }, (_, i) => card(String(i), `word ${i}`, `translation ${i}`)));
  const questions = startQuizRound(pool, 'mixed');
  assert.equal(questions.length, 20);
  assert.equal(new Set(questions.map((question) => question.card.cardId)).size, 20);
  assert.equal(questions.filter((question) => question.direction === 'word-to-translation').length, 10);
  for (const { options, answerKey } of questions) {
    assert.equal(new Set(options.map((option) => option.key)).size, 4);
    assert.ok(options.some((option) => option.key === answerKey));
  }
});

test('small decks adapt their option count and omit questions with no distractors', () => {
  const cards = [card('1', 'chat', 'cat'), card('2', 'chien', 'dog'), card('3', 'renard', 'fox')];
  for (const size of [0, 1, 2, 3]) {
    const questions = startQuizRound(prepareQuiz(cards.slice(0, size)), 'mixed');
    assert.equal(questions.length, size < 2 ? 0 : size);
    assert.ok(questions.every(({ options }) => options.length === size));
  }
  const synonyms = [card('1', 'vite', 'quickly'), card('2', 'rapidement', 'quickly')];
  assert.deepEqual(startQuizRound(prepareQuiz(synonyms), 'mixed'), []);
});

test('ambiguous spellings are omitted as prompts but retained in reverse', () => {
  const pool = prepareQuiz([
    card('1', 'fly', 'лететь'),
    card('2', ' Fly! ', 'муха'),
    card('3', 'flying', 'летящий', ['fly']),
    card('4', 'swim', 'плавать'),
  ]);
  const questions = startQuizRound(pool, 'word-to-translation');
  assert.deepEqual(questions.map(q => q.card.cardId).sort(), ['3', '4']);
  assert.equal(startQuizRound(pool, 'translation-to-word').length, 4);
  assert.ok(startQuizRound(pool, 'mixed').every(q => !['1', '2'].includes(q.card.cardId) || q.direction === 'translation-to-word'));
});

test('reverse questions exclude synonyms and known alternative answers', () => {
  const pool = prepareQuiz([
    card('1', 'big', 'большой', ['huge']),
    card('2', 'large', 'Большой.'),
    card('3', 'huge', 'огромный'),
    card('4', 'small', 'маленький'),
  ]);
  const question = startQuizRound(pool, 'translation-to-word').find(({ card }) => card.cardId === '1');
  assert.deepEqual(question.options.map(({ key }) => key).sort(), ['big', 'small']);
});

test('a retry keeps only the missed cards and their original directions', () => {
  const pool = prepareQuiz([card('1', 'chat', 'cat'), card('2', 'chien', 'dog'), card('3', 'renard', 'fox')]);
  const [missed] = startQuizRound(pool, 'mixed');
  const retry = repeatQuizQuestions(pool, [missed]);
  assert.equal(retry.length, 1);
  assert.equal(retry[0].card.cardId, missed.card.cardId);
  assert.equal(retry[0].direction, missed.direction);
  assert.equal(retry[0].options.length, 3);
});

test('combined quiz keeps matching cards and uses only same-pair distractors', () => {
  const withLanguages = (targetLanguage, translationLanguage, value) => ({ ...value, targetLanguage, translationLanguage });
  const cards = [
    withLanguages('fr', 'en', card('deck-1-cat', 'chat', 'cat')),
    withLanguages('fr', 'en', card('deck-2-cat', 'chat', 'cat')),
    withLanguages('fr', 'en', card('dog', 'chien', 'dog')),
    withLanguages('fr', 'ru', card('fox', 'renard', 'лиса')),
    withLanguages('ko', 'en', card('apple', '사과', 'apple')),
    withLanguages('ko', 'en', card('pear', '배', 'pear')),
  ];
  const pool = prepareQuiz(cards);
  for (const direction of ['word-to-translation', 'translation-to-word']) {
    const questions = startQuizRound(pool, direction);
    assert.deepEqual(questions.map(({ card }) => card.cardId).sort(),
      ['apple', 'deck-1-cat', 'deck-2-cat', 'dog', 'pear']);
    for (const question of questions.filter(({ card }) => card.cardId.startsWith('deck-'))) {
      assert.deepEqual(question.options.map(({ key }) => key).sort(),
        direction === 'word-to-translation' ? ['cat', 'dog'] : ['chat', 'chien']);
    }
  }
});

test('lazy draws preserve the source, visit each position once and stop on demand', () => {
  const { randomOrder } = require('../src/practice/shuffle.ts');
  const source = Object.freeze(Array.from({ length: 5000 }, (_, i) => i));
  assert.deepEqual([...randomOrder(source)].sort((a, b) => a - b), source);
  let reads = 0;
  const tracked = new Proxy(source, { get(items, key) {
    if (key !== 'length') reads++;
    return items[key];
  } });
  const draws = randomOrder(tracked);
  draws.next();
  draws.next();
  draws.next();
  assert.equal(reads, 3);
});
