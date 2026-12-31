const { searchTokens } = require('../src/languages/korean/tokens.ts');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { matchExact, matchLemmas } = require('../src/languages/korean/match.ts');
const { prepareCloze } = require('../src/cloze/cloze-round.ts');

test('Korean corpus matches irregular lemmas and preserves UTF-16 ranges for the entire inflected form', () => {
  const text = '🎵 어제 음악을 들었어요.';
  const match = matchLemmas(text, '들어요', [
    ['어제', 'MAG', 3, 5], ['음악', 'NNG', 6, 8], ['듣다', 'VV', 10, 11],
  ], searchTokens([{ lemma: '듣다', form: '듣', tag: 'VV-I', start: 0, end: 1 }]));
  assert.equal(text.slice(match.highlight.start, match.highlight.end), '들');
  assert.equal(text.slice(match.gap.start, match.gap.end), '들었어요');
  assert.equal(match.grammar, 'VV:었어요');
});

test('Korean phrase search requires adjacent ordered lemmas and respects particles and punctuation', () => {
  const query = searchTokens([
    { lemma: '음악', form: '음악', tag: 'NNG', start: 0, end: 2 },
    { lemma: '을', form: '을', tag: 'JKO', start: 2, end: 3 },
    { lemma: '듣다', form: '듣', tag: 'VV-I', start: 4, end: 5 },
  ]);
  assert.ok(matchLemmas('매일 음악을 들어요.', '음악을 듣다', [
    ['매일', 'MAG', 0, 2], ['음악', 'NNG', 3, 5], ['듣다', 'VV', 7, 8],
  ], query));
  assert.equal(matchLemmas('음악이 들어요.', '음악을 듣다', [['음악', 'NNG', 0, 2], ['듣다', 'VV', 4, 5]], query), null);
  assert.equal(matchLemmas('음악을. 들어요.', '음악을 듣다', [['음악', 'NNG', 0, 2], ['듣다', 'VV', 5, 6]], query), null);
  assert.equal(matchLemmas('음악을 자주 들어요.', '음악을 듣다', [
    ['음악', 'NNG', 0, 2], ['자주', 'MAG', 4, 6], ['듣다', 'VV', 7, 8],
  ], query), null);
});

test('derivational suffixes mirror corpus lemma keys and repeated surface forms cannot produce a gap', () => {
  const query = searchTokens([
    { lemma: '공부', form: '공부', tag: 'NNG', start: 0, end: 2 },
    { lemma: '하', form: '하', tag: 'XSV', start: 2, end: 3 },
  ]);
  assert.equal(query[0].lemma, '공부하다');
  assert.equal(query[0].pos, 'VV');
  assert.equal(matchExact('사과, 사과를 말고 사과 주세요.', '사과', []).gap, null);
  assert.equal(matchExact('사과나무가 보여요.', '사과', []), null);
});

test('corpus cloze uses attested forms from other words with compatible grammar', () => {
  const words = [
    { id: 'a', text: '먹다', translation: 'eat', reading: null, acceptedAnswers: [] },
    { id: 'b', text: '읽다', translation: 'read', reading: null, acceptedAnswers: [] },
    { id: 'c', text: '가다', translation: 'go', reading: null, acceptedAnswers: [] },
  ];
  const examples = [
    ['a', '먹었어요.', 'VV:었어요'], ['b', '읽었어요.', 'VV:었어요'], ['c', '갔어요.', 'VV:았어요'],
  ].map(([wordId, sentence, grammar]) => {
    const text = '어제 ' + sentence;
    return { id: wordId, wordId, text, translation: null, gap: { start: 3, end: text.length - 1 }, corpus: { grammar } };
  });
  const result = prepareCloze(words, examples, 'ko');
  assert.equal(result.length, 2);
  assert.deepEqual(result.find(({ wordId }) => wordId === 'a').options.map(({ label }) => label).sort(), ['먹었어요', '읽었어요']);
});

test('live Korean analysis uses complete written words, including contracted past tense and phrases', () => {
  const { locateKorean } = require('../src/languages/korean/match.ts');
  const token = (lemma, tag, start, end) => ({ form: lemma, lemma, tag, start, end });
  const go = token('가다', 'VV', 3, 4);
  const past = token('었', 'EP', 3, 4);
  const ending = token('어요', 'EF', 4, 6);
  const sentence = [token('어제', 'MAG', 0, 2), go, past, ending];
  const found = locateKorean('가다', '어제 갔어요.', [go], sentence);
  assert.deepEqual(found, { gap: { start: 3, end: 6 }, grammar: 'VV:었어요' });
  assert.equal(locateKorean('가다', '어제 갔어요. 또 가요.', [go],
    [...sentence, token('가다', 'VV', 10, 11)]), null);
  const coffee = token('커피', 'NNG', 3, 5);
  const particle = token('를', 'JKO', 5, 6);
  const drink = token('마시다', 'VV', 7, 9);
  const phrase = [coffee, particle, drink];
  const match = locateKorean('커피를 마시다', '오늘 커피를 마셨어요.', phrase,
    [...phrase, token('었','EP',8,9), token('어요','EF',9,11)]);
  assert.deepEqual(match.gap, { start: 3, end: 11 });
});

test('typed and generated examples share compatible forms with the corpus', () => {
  const words = ['먹다', '읽다', '가다'].map((text, i) => ({ id: String(i), text,
    translation: String(i), reading: null, acceptedAnswers: [] }));
  const examples = ['먹었어요', '읽었어요', '가요'].map((form, i) => ({
    id: String(i), wordId: String(i), text: '어제 ' + form, gap: { start: 3, end: 3 + form.length },
    ...(i === 0 ? { corpus: { grammar: 'VV:었어요' } } : { grammar: i === 1 ? 'VV:었어요' : 'VV:요' }),
  }));
  const round = prepareCloze(words, examples, 'ko');
  assert.equal(round.length, 2);
  assert.deepEqual(round[0].options.map(option => option.label).sort(), ['먹었어요', '읽었어요']);
});
