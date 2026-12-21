const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AudioAttempt, asWave } = require('../src/speech/audio-attempt.ts');
const { pickSpeechHints } = require('../src/speech/context-hints.ts');
const { gradeSpeech } = require('../src/speech/grader.ts');

const pcm = (ms, amplitude = 0) => new Int16Array(ms * 16).fill(amplitude).buffer;

test('phrase recording keeps the full utterance and waits through a short pause', () => {
  const attempt = new AudioAttempt(true, true);
  assert.equal(attempt.push(pcm(2200, 1300)), false);
  assert.equal(attempt.push(pcm(850)), false);
  assert.equal(attempt.push(pcm(2100, 1300)), false);
  assert.equal(attempt.push(pcm(1300)), true);
  assert.equal(attempt.hasSpeech, true);
  const clip = attempt.pcm();
  assert.equal(clip.byteLength, 6450 * 32);
  assert.equal(new Int16Array(clip)[0], 1300);
  const wave = Buffer.from(asWave(clip));
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wave.readUInt32LE(24), 16000);
  assert.equal(wave.readUInt32LE(40), clip.byteLength);
});

test('quiet recordings do not qualify for recognition and manual mode still has a duration limit', () => {
  const silent = new AudioAttempt(false, true);
  assert.equal(silent.push(pcm(4000)), true);
  assert.equal(silent.hasSpeech, false);

  const manual = new AudioAttempt(false, false);
  assert.equal(manual.push(pcm(100, 1500)), false);
  assert.equal(manual.hasSpeech, true);
  assert.equal(manual.push(pcm(1100)), false);
  assert.equal(manual.push(pcm(6000)), true);
  assert.equal(manual.pcm().byteLength, 6000 * 32);
});

test('context hints are sampled without duplicates and require five distinct terms', () => {
  assert.deepEqual(pickSpeechHints(['one', 'one ', 'two', 'three', 'four']), []);
  const terms = Array.from({ length: 60 }, (_, i) => `term ${i}`);
  const result = pickSpeechHints(['', ...terms, terms[0]], () => 0.9);
  assert.equal(new Set(result).size, 20);
  assert.ok(result.every((item) => terms.includes(item)));
  assert.notEqual(result[0], terms[0]);
});

test('only the leading transcription can be exact and a partial phrase stays distinct', () => {
  assert.equal(gradeSpeech(['밥'], ['밤', '밥'], 'ko').verdict, 'exact');
  assert.equal(gradeSpeech(['다른 말', '밥'], ['밥'], 'ko').verdict, 'close');
  assert.equal(gradeSpeech(['A different word', 'I think it is a cat'], ['cat'], 'en').verdict, 'close');
  assert.equal(gradeSpeech(['개'], ['게'], 'ko').verdict, 'miss');
  const expected = 'I want to learn Korean';
  const partial = gradeSpeech(['I want'], [expected], 'en');
  assert.equal(partial.verdict, 'miss');
  assert.deepEqual(partial.diff.expected.map(({ start, end }) => expected.slice(start, end)), ['to', 'learn', 'Korean']);
});

test('speech differences point to the original transcript and displayed answer', () => {
  const expected = '“Don’t stop!”';
  const result = gradeSpeech(['  Do not STAY.  '], [expected, 'Do not stray'], 'en');
  assert.equal(result.transcript, 'Do not STAY.');
  assert.deepEqual(result.diff.expected, [{ kind: 'missing', start: 7, end: 11 }]);
  assert.deepEqual(result.diff.heard, [{ kind: 'extra', start: 7, end: 11 }]);
  assert.deepEqual(new Set(gradeSpeech(['Wait.'], ['Don’t'], 'en').diff.expected.map(({ start }) => start)), new Set([0]));
});

test('a complete word or contiguous phrase matches inside the leading transcript', () => {
  const transcript = 'I think it is a cat, yes.';
  const result = gradeSpeech([transcript], ['cat'], 'en');
  assert.equal(result.verdict, 'exact');
  assert.equal(result.transcript, transcript);
  assert.equal(gradeSpeech(['I am not sure, but good morning!'], ['good morning'], 'en').verdict, 'exact');
  assert.equal(gradeSpeech(['Наверное, это ёлка.'], ['елка'], 'ru').verdict, 'exact');
  assert.notEqual(gradeSpeech(['I said catalog'], ['cat'], 'en').verdict, 'exact');
  assert.notEqual(gradeSpeech(['I said good and then morning'], ['good morning'], 'en').verdict, 'exact');
  assert.notEqual(gradeSpeech(['I said morning, then good'], ['good morning'], 'en').verdict, 'exact');
});

test('answer containment respects boundaries in Korean and in text without word spaces', () => {
  assert.equal(gradeSpeech(['음 한국어를 공부해요 네'], ['한국어를공부해요'], 'ko').verdict, 'exact');
  assert.notEqual(gradeSpeech(['음 김밥 네'], ['밥'], 'ko').verdict, 'exact');
  assert.equal(gradeSpeech(['昨日、図書館に行きました。'], ['図書館'], 'ja').verdict, 'exact');
});

test('the grader handles agreed language normalizations without changing written answer checks', () => {
  assert.equal(gradeSpeech(['한국어를 공부해요'], ['한국어를공부해요'], 'ko-KR').verdict, 'exact');
  assert.equal(gradeSpeech(["I don't know"], ['I do not know'], 'en').verdict, 'exact');
  assert.equal(gradeSpeech(['елка'], ['ёлка'], 'ru').verdict, 'exact');
  assert.equal(gradeSpeech([''], ['test'], 'en').verdict, 'miss');
});

test('Whisper sound markers are ignored without blocking valid transcriptions', () => {
  const { cleanWhisperTranscript } = require('../src/speech/whisper-transcript.ts');
  assert.equal(cleanWhisperTranscript('[BLANK_AUDIO]'), '');
  assert.equal(cleanWhisperTranscript('[MUSIC]\nThank you for watching.'), 'Thank you for watching.');
});

test('phrase progress can reveal an out-of-order word while requiring order for the final verdict', () => {
  const { speechParts } = require('../src/speech/speech-language.ts');
  const { heardPartIndexes } = require('../src/speech/phrase-progress.ts');
  const parts = speechParts('Good morning', 'en');
  assert.deepEqual(heardPartIndexes(parts, 'Morning', 'en-US'), [1]);
  assert.deepEqual(heardPartIndexes(parts, 'Morning, then good', 'en-US'), [0, 1]);
  assert.notEqual(gradeSpeech(['Morning, then good'], ['Good morning'], 'en-US').verdict, 'exact');
  assert.deepEqual(heardPartIndexes(parts, 'Goodness!', 'en'), []);
});

test('each spoken occurrence fills at most one repeated slot', () => {
  const { speechParts } = require('../src/speech/speech-language.ts');
  const { heardPartIndexes } = require('../src/speech/phrase-progress.ts');
  const parts = speechParts('very very good', 'en');
  assert.deepEqual(heardPartIndexes(parts, 'very good', 'en'), [0, 2]);
  assert.deepEqual(heardPartIndexes(parts, 'very very good', 'en'), [0, 1, 2]);
});

test('Korean progress respects written word groups and accepts different internal spacing', () => {
  const { speechParts } = require('../src/speech/speech-language.ts');
  const { heardPartIndexes } = require('../src/speech/phrase-progress.ts');
  const parts = speechParts('한국어를 공부해요', 'ko');
  assert.deepEqual(heardPartIndexes(parts, '공부해요', 'ko-KR'), [1]);
  assert.deepEqual(heardPartIndexes(parts, '네 한국어를공부해요', 'ko'), [0, 1]);
  assert.deepEqual(heardPartIndexes(parts, '네 한국 어를 공부해요', 'ko'), [0, 1]);
  assert.deepEqual(heardPartIndexes(speechParts('밥 먹어요', 'ko'), '김밥 먹어요', 'ko'), [1]);
});

test('live acceptance waits for a complete exact phrase in the primary transcript', () => {
  const { exactSpeechMatch } = require('../src/speech/grader.ts');
  const matches = exactSpeechMatch(['good morning', 'morning everyone'], 'en-US');
  assert.equal(matches('good'), false);
  assert.equal(matches('morning good'), false);
  assert.equal(matches('a good mournin'), false);
  assert.equal(matches('I said good morning'), true);
  assert.equal(matches('morning everyone'), true);
  assert.equal(exactSpeechMatch(['밥'], 'ko')('김밥'), false);
});
