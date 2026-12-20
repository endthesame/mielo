const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGapMatcher, splitGap } = require('../src/cloze/cloze-gap.ts');
const { prepareCloze } = require('../src/cloze/cloze-round.ts');

test('auto gaps preserve the source text and match complete words and phrases', () => {
  const { find } = createGapMatcher('en');
  const text = '📚 I TAKE  CARE of my plants.';
  const gap = find(text, 'take care of', 'automatic');
  assert.deepEqual(splitGap(text, gap), { before: '📚 I ', answer: 'TAKE  CARE of', after: ' my plants.' });
  assert.equal(find('Put the cart away.', 'art', 'automatic'), null);
  assert.equal(find('Art inspires art.', 'art', 'automatic'), null);
  assert.equal(find('Art!', 'art', 'automatic'), null);
});

test('auto gaps handle combining marks and segment sentences without spaces', () => {
  const french = createGapMatcher('fr');
  const text = 'Je prends un cafe\u0301.';
  assert.equal(splitGap(text, french.find(text, 'café', 'automatic')).answer, 'cafe\u0301');
  assert.equal(french.find(text, 'cafe', 'automatic'), null);
  const japanese = '毎朝ご飯を食べる。';
  const gap = createGapMatcher('ja').find(japanese, '食べる', 'automatic');
  assert.deepEqual(splitGap(japanese, gap), { before: '毎朝ご飯を', answer: '食べる', after: '。' });
});

test('manual gaps preserve inflections and reject duplicates, exposed answers and stale offsets', () => {
  const { find, resolve } = createGapMatcher('en');
  assert.equal(find('She went home.', 'go', 'automatic'), null);
  const gap = find('She went home.', 'went', 'manual');
  assert.deepEqual(resolve('She went home.', 'go', gap), { start: 4, end: 8 });
  assert.equal(resolve('She went home.', 'go', { start: 4, end: 100 }), null);
  assert.equal(find('She went home and he went to work.', 'went', 'manual'), null);
  assert.equal(resolve('She went home, then told him to go.', 'go', gap), null);
});

const word = (id, text, translation = id, acceptedAnswers = []) => ({ id, text, translation, acceptedAnswers, reading: null });
const example = (id, wordId, text, gap = null) => ({ id, wordId, text, translation: 'Перевод примера', gap });

test('cloze choices use the source form and exclude duplicates and known alternatives', () => {
  const words = [
    word('target', 'go', 'идти', ['leave']),
    word('synonym', 'walk', 'идти'),
    word('alternative', 'leave'),
    word('same-form', 'went'),
    word('known-alternative', 'depart', 'уходить', ['go']),
    word('distractor', 'stayed'),
  ];
  const text = 'She went home.';
  const gap = createGapMatcher('en').find(text, 'went', 'manual');
  const examples = [example('manual', 'target', text, gap), example('invalid', 'target', 'This has no target.')];

  const [question, extra] = prepareCloze(words, examples, 'en');
  assert.equal(extra, undefined);
  assert.equal(question.answer, 'went');
  assert.equal(question.translation, 'Перевод примера');
  assert.deepEqual(new Set(question.options.map(({ label }) => label)), new Set(['went', 'stayed']));
  assert.deepEqual(prepareCloze(words.slice(0, -1), examples, 'en'), []);
});

test('cloze rounds sample at most twenty words, with at most four choices each', () => {
  const words = Array.from({ length: 25 }, (_, index) => word(String(index), `word${index}`));
  const examples = words.flatMap(({ id, text }) => [
    example(`${id}-a`, id, `I learned ${text} in class.`),
    example(`${id}-b`, id, `I wrote ${text} on paper.`),
  ]);
  const questions = prepareCloze(words, examples, 'en');
  assert.equal(questions.length, 20);
  assert.equal(new Set(questions.map(({ wordId }) => wordId)).size, 20);
  for (const { options, answerKey } of questions) {
    assert.equal(new Set(options.map(({ key }) => key)).size, 4);
    assert.equal(options.filter(({ key }) => key === answerKey).length, 1);
  }
});

test('combined cloze shares choices only among decks studying the same language', () => {
  const { prepareStudyCloze } = require('../src/cloze/cloze-study.ts');
  const decks = [
    { id: 'one', name: 'Lesson 1', targetLanguage: 'en' },
    { id: 'two', name: 'Lesson 2', targetLanguage: 'en' },
    { id: 'three', name: 'Japanese', targetLanguage: 'ja' },
  ];
  const words = [
    { ...word('w1', 'dog', 'собака'), deckId: 'one' },
    { ...word('w2', 'dog', 'собака'), deckId: 'two' },
    { ...word('w3', 'cat', 'кошка'), deckId: 'two' },
    { ...word('w4', '猫', 'кошка'), deckId: 'three' },
  ];
  const examples = [
    example('e1', 'w1', 'That dog is fast.'),
    example('e2', 'w2', 'My dog sleeps.'),
    example('e4', 'w4', '猫が眠い。'),
  ];
  const questions = prepareStudyCloze(decks, { words, examples }, Infinity).sort((a, b) => a.exampleId.localeCompare(b.exampleId));
  assert.deepEqual(questions.map(({ exampleId, deckName }) => [exampleId, deckName]), [['e1', 'Lesson 1'], ['e2', 'Lesson 2']]);
  for (const { options } of questions) assert.deepEqual(options.map(({ key }) => key).sort(), ['cat', 'dog']);
  assert.deepEqual(prepareStudyCloze([], { words, examples }), []);
});
