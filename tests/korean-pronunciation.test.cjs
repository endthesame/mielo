const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeKoreanPronunciation, compareKoreanPronunciation } = require('../src/speech/korean-pronunciation.ts');
const { exactSpeechMatch, gradeSpeech } = require('../src/speech/grader.ts');

test('Korean pronunciation handles common coda changes without joining words', () => {
  const examples = {
    밥이: '바비', 한국어: '한구거',
    국물: '궁물', 학년: '항년', 입니다: '임니다',
    같이: '가치', 굳이: '구지', 굳히다: '구치다',
    좋다: '조타', 많다: '만타', 축하: '추카',
    닭: '닥', 값: '갑', 없다: '업따', 값이: '갑씨',
    강아지: '강아지',
  };
  for (const [written, pronounced] of Object.entries(examples)) {
    assert.equal(normalizeKoreanPronunciation(written), pronounced, written);
  }
  assert.equal(normalizeKoreanPronunciation('국물, 밥이!'), '궁물, 바비!');
  assert.equal(normalizeKoreanPronunciation('밥 안'), '밥 안');
  assert.equal(normalizeKoreanPronunciation('국물'.normalize('NFD')), '궁물');
});

test('Korean fuzzy grading uses weighted jamo and a threshold for short answers', () => {
  assert.equal(gradeSpeech(['게'], ['개'], 'ko').score, 0.925);
  assert.equal(gradeSpeech(['카'], ['가'], 'ko').score, 0.775);
  assert.equal(gradeSpeech(['방'], ['밥'], 'ko-KR').verdict, 'close');
  assert.equal(gradeSpeech(['물'], ['밥'], 'ko').verdict, 'miss');
  assert.equal(compareKoreanPronunciation('가요', '학교에 가요'), null);
  assert.equal(compareKoreanPronunciation('한국 101', '한곡 101'), null);
  assert.equal(gradeSpeech(['cut'], ['cat'], 'en').verdict, 'miss');
});

test('Korean phonetic matches provide feedback without triggering automatic acceptance', () => {
  const result = gradeSpeech(['궁물 조아요.'], ['국물 좋아요'], 'ko');
  assert.equal(result.verdict, 'close');
  assert.equal(result.transcript, '궁물 조아요.');
  assert.equal(exactSpeechMatch(['국물 좋아요'], 'ko')(result.transcript), false);
  assert.equal(gradeSpeech(['네, 국물 좋아요!'], ['국물 좋아요'], 'ko').verdict, 'exact');
  assert.equal(gradeSpeech(['가요 가치'], ['같이 가요'], 'ko').verdict, 'miss');
  assert.equal(gradeSpeech([''], ['밥'], 'ko').verdict, 'miss');
});
