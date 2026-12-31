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

const { createClozeRound } = require('../src/cloze/cloze-study.ts');
const { checkClozeInput, summarizeCloze } = require('../src/cloze/cloze-answer.ts');
const { countClozeWords } = require('../src/cloze/cloze-round.ts');
const { createFormSession } = require('../src/languages/word-forms.ts');
const { sameKoreanLexemes } = require('../src/languages/korean/tokens.ts');

test('one marked example is playable without options and does not change the default format', () => {
  const decks = [{ id: 'd', name: 'Lesson', targetLanguage: 'ko' }];
  const words = [{ ...word('go', '가다'), deckId: 'd' }];
  const text = '어제 학교에 갔어요.';
  const gap = { start: text.indexOf('갔'), end: text.indexOf('.') };
  const examples = [example('1', 'go', text, gap)];
  const round = createClozeRound(decks, { words, examples }, 'choice');
  assert.equal(round.mode, 'type');
  assert.equal(round.fallback, true);
  assert.deepEqual(round.questions[0].options, []);
  assert.equal(round.questions[0].answer, '갔어요');
  assert.equal(countClozeWords(words, [...examples, ...examples], 'ko'), 1);
  assert.equal(createClozeRound(decks, { words, examples }, 'type').fallback, false);
  words.push({ ...word('eat', '먹다'), deckId: 'd' });
  assert.equal(createClozeRound(decks, { words, examples }, 'choice').mode, 'choice');
  assert.equal(createClozeRound(decks, { words, examples }, 'type').questions[0].options.length, 2);
});

test('typed prompts keep their own language, reject leaked answers and respect corpus exclusions', () => {
  const decks = ['ko', 'en'].map(code => ({ id: code, targetLanguage: code, name: code }));
  const words = decks.map(({ id }) => ({ ...word(id, id === 'ko' ? '사과' : 'eat'), deckId: id }));
  const examples = [example('k', 'ko', '사과 주세요.'), example('e', 'en', 'We eat now.')];
  const round = createClozeRound(decks, { words, examples }, 'type');
  assert.deepEqual(round.questions.map(q => q.language).sort(), ['en', 'ko']);
  assert.ok(round.questions.every(q => q.options.length === 0));
  const invalid = [example('x', 'en', 'Eat and eat.', { start: 0, end: 3 }), { ...examples[1], corpus: {} }];
  assert.deepEqual(prepareCloze(words, invalid, 'en', { mode: 'type' }), []);
  assert.equal(countClozeWords(words, invalid, 'en'), 0);
});

function target(language, answer) {
  return { language, answer, answerKey: createGapMatcher(language).key(answer) };
}

test('exact answers use language normalization before loading optional analyzers', async () => {
  const unexpected = () => assert.fail('analyzer should not run');
  for (const [language, answer, typed] of [['ko', '갔어요', '갔어요'.normalize('NFD')], ['es', 'Tomé café', ' tomé   CAFÉ '], ['tr', 'I', 'ı']]) {
    assert.equal((await checkClozeInput(target(language, answer), typed, unexpected)).result, 'correct');
  }
});

test('form analyzers load once per language, are optional, and cannot award full credit', async () => {
  let opened = 0, closed = 0;
  const session = createFormSession({ ko: async () => {
    opened++;
    return { async sameLexemes(a, b) { return a === '갔어요' && b === '가다'; }, async dispose() { closed++; } };
  } });
  const grade = async (lang, value) => (await checkClozeInput(target(lang, '갔어요'), value, session.sameLexemes)).result;
  assert.equal(await grade('en', '가다'), 'different');
  assert.equal(opened, 0);
  assert.equal(await grade('ko-KR', '가다'), 'form');
  assert.equal(await grade('ko', '먹다'), 'different');
  assert.equal(opened, 1);
  session.dispose();
  assert.equal(await grade('ko', '가다'), 'different');
  assert.equal(closed, 1);
  for (const load of [async () => null, async () => { throw Error('unavailable'); },
    async () => ({ async sameLexemes() { throw Error('native error'); } })]) {
    const fallback = createFormSession({ ko: load });
    assert.equal((await checkClozeInput(target('ko', '갔어요'), '가다', fallback.sameLexemes)).result, 'different');
    fallback.dispose();
  }
});

test('Korean feedback compares full ordered lexical sequences, including derived verbs', () => {
  const token = (lemma, tag, start = 0, end = 1) => ({ form: lemma, lemma, tag, start, end });
  const go = token('가다', 'VV');
  const past = token('었', 'EP');
  const end = token('어요', 'EF');
  const school = token('학교', 'NNG', 0, 2);
  assert.ok(sameKoreanLexemes([go, past, end], [go, token('다', 'EF')]));
  assert.ok(sameKoreanLexemes([token('공부','NNG',0,2), token('하','XSV',2,3), past, end], [token('공부하다','VV')]));
  assert.ok(sameKoreanLexemes([school, go, past, end], [school, go]));
  for (const wrong of [[go, school], [school], [school, go, go], [school, token('안','MAG'), go],
    [school, token('가다','NNG')], [school, go, token('ABC','SL')]]) {
    assert.equal(sameKoreanLexemes([school, go, past, end], wrong), false);
  }
  assert.equal(sameKoreanLexemes([end], [past]), false);
});

test('typed, hinted and revealed answers are accounted separately', () => {
  assert.deepEqual(summarizeCloze([
    { via: 'typed', result: 'correct' }, { via: 'hint', result: 'correct' },
    { via: 'typed', result: 'form' }, { via: 'typed', result: 'different' },
    { via: 'hint', result: 'incorrect' }, { via: 'reveal', result: 'revealed' },
  ]), { correct: 2, independent: 1, hinted: 1, revealed: 1 });
});

test('a stalled model cannot block the round or start more checks', async () => {
  let checks = 0;
  const session = createFormSession({ ko: async () => ({
    sameLexemes() { checks++; return new Promise(() => {}); },
  }) }, 5);
  assert.equal(await session.sameLexemes('ko', '갔어요', '가다'), false);
  assert.equal(await session.sameLexemes('ko', '갔어요', '갔습니다'), false);
  assert.equal(checks, 1);
  session.dispose();
});

const { selectionGap, resolveBlank, canAnalyze, analyzeBlank } = require('../src/cloze/blank.ts');

test('native selection trims spaces, preserves UTF-16 and rejects partial, repeated or exposed answers', () => {
  const en = createGapMatcher('en');
  const select = (text, word, passage) => {
    const start = text.indexOf(passage);
    return selectionGap(en, text, word, { start, end: start + passage.length });
  };
  assert.deepEqual(select('📚 She went home.', 'go', ' went '), { start: 7, end: 11 });
  assert.equal(select('The cat sleeps.', 'cat', 'ca'), null);
  assert.equal(select('Go home, then go back.', 'go', 'Go'), null);
  assert.equal(select('She went home to go shopping.', 'go', 'went'), null);
  assert.equal(select('She went home.', 'go', 'She went home'), null);
});

test('reading-only and manual choices take precedence over automatic analysis', async () => {
  const word = '가다';
  const text = '어제 학교에 갔어요.';
  const marked = { text, gap: { start: 7, end: 10 }, gapMode: 'manual' };
  const reading = { text: '우리 학교', gap: null, gapMode: 'reading' };
  assert.equal(resolveBlank(createGapMatcher('ko'), reading, '학교'), null);
  assert.equal(canAnalyze('ko', '학교', reading), false);
  assert.equal(canAnalyze('ko', word, marked), false);
  assert.equal(canAnalyze('ko', word, { text }), true);
  assert.equal(canAnalyze('en', 'go', { text: 'She went home.' }), false);
  const session = createFormSession({ ko: async () => ({
    locate: async () => ({ gap: marked.gap, grammar: 'VV:어요' }),
  }) });
  assert.deepEqual(await analyzeBlank(session, 'ko', word, { text }),
    { gap: marked.gap, grammar: 'VV:어요', gapMode: 'analyzed' });
  session.dispose();
  assert.equal(await analyzeBlank(session, 'ko', word, { text }), undefined);
});
