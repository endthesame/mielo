const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchLiveAnswer } = require('../src/review/live-match.ts');
const { LiveTranscriber } = require('../src/speech/live-transcriber.ts');
const { SpokenAnswerAttempt } = require('../src/speech/spoken-answer-attempt.ts');
const { speechParts } = require('../src/speech/speech-language.ts');

const audio = (length, sample) => new Int16Array(length).fill(sample).buffer;
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('точное и ограниченное нечёткое совпадение без совпадения по началу слова', () => {
  assert.equal(matchLiveAnswer('  食べる。 ', ['食べる', 'たべる']), 'exact');
  assert.equal(matchLiveAnswer('たべる', ['食べる', 'たべる']), 'exact');
  assert.equal(matchLiveAnswer('heloo', ['hello']), 'fuzzy');
  assert.equal(matchLiveAnswer('hell', ['hello']), null);
  assert.equal(matchLiveAnswer('사과', ['사과']), 'exact');
  assert.equal(matchLiveAnswer('사가', ['사과']), null);
  assert.equal(matchLiveAnswer('...', ['hello']), null);
});

test('тишина не запускает распознавание и одновременно работает только один запрос', async () => {
  let time = 1000, calls = 0, resolve;
  const results = [];
  const session = new LiveTranscriber(() => { calls++; return new Promise((done) => { resolve = done; }); }, (text) => results.push(text), assert.fail, () => time);
  session.pushAudio(audio(16000, 0));
  assert.equal(calls, 0);
  session.pushAudio(audio(10000, 1000));
  assert.equal(calls, 1);
  time += 1000;
  session.pushAudio(audio(10000, 1000));
  assert.equal(calls, 1);
  resolve(' 안녕 ');
  await flush();
  assert.deepEqual(results, [{ text: '안녕', segment: 1 }]);
  await session.close();
});

test('поздний результат сохраняется после паузы, но не после закрытия', async () => {
  let time = 1000, resolve;
  const results = [];
  const session = new LiveTranscriber(() => new Promise((done) => { resolve = done; }), (text) => results.push(text), assert.fail, () => time);
  session.pushAudio(audio(10000, 1000));
  time += 2000;
  session.pushAudio(audio(1600, 0));
  resolve('猫');
  await flush();
  assert.deepEqual(results, [{ text: '猫', segment: 1 }]);
  time += 1000;
  session.pushAudio(audio(10000, 1000));
  const closing = session.close();
  resolve('犬');
  await closing;
  assert.deepEqual(results, [{ text: '猫', segment: 1 }]);
});

test('phrase recognition accumulates audio within a segment and starts a new one after a pause', async () => {
  let time = 1000;
  const lengths = [];
  const results = [];
  const phrase = 'very very';
  const attempt = new SpokenAnswerAttempt(speechParts(phrase, 'en'), [phrase], 'en');
  const grades = [];
  const session = new LiveTranscriber(async (snapshot) => {
    lengths.push(snapshot.byteLength / 2);
    return 'very';
  }, (update) => {
    results.push(update);
    grades.push(attempt.observe(update).grade?.verdict);
  }, assert.fail, () => time, true);
  session.pushAudio(audio(10000, 1000));
  await flush();
  for (let index = 0; index < 3; index++) {
    time += 600;
    session.pushAudio(audio(10000, 1000));
    await flush();
  }
  assert.deepEqual(lengths, [10000, 30000]);
  time += 700;
  session.pushAudio(audio(1600, 0));
  session.pushAudio(audio(10000, 1000));
  await flush();
  assert.deepEqual(lengths, [10000, 30000, 10000]);
  assert.deepEqual(results, [{ text: 'very', segment: 1 }, { text: 'very', segment: 1 }, { text: 'very', segment: 2 }]);
  assert.deepEqual(grades, [undefined, undefined, 'exact']);
  await session.close();
});

test('результат старого высказывания не применяется к новому', async () => {
  let time = 1000, resolve;
  const results = [];
  const session = new LiveTranscriber(() => new Promise((done) => { resolve = done; }), (text) => results.push(text), assert.fail, () => time);
  session.pushAudio(audio(10000, 1000));
  time += 2000;
  session.pushAudio(audio(1600, 0));
  time += 100;
  session.pushAudio(audio(1600, 1000));
  resolve('старый ответ');
  await flush();
  assert.deepEqual(results, []);
  await session.close();
});

test('Whisper keeps the latest three seconds in order without mutating earlier snapshots', async () => {
  let time = 1000;
  const snapshots = [];
  const session = new LiveTranscriber(async data => {
    snapshots.push(new Int16Array(data));
    return '';
  }, () => {}, assert.fail, () => time);
  for (const [size, value] of [[12000, 501], [40000, 502], [7000, 503], [50000, 504]]) {
    const input = audio(size, value);
    session.pushAudio(input);
    new Int16Array(input).fill(0);
    time += 800;
    await flush();
  }
  await session.close();
  assert.deepEqual(snapshots.map(samples => samples.length), [12000, 48000, 48000, 48000]);
  assert.ok(snapshots[0].every(sample => sample === 501));
  assert.ok(snapshots[1].every((sample, i) => sample === (i < 8000 ? 501 : 502)));
  assert.ok(snapshots[2].every((sample, i) => sample === (i < 1000 ? 501 : i < 41000 ? 502 : 503)));
  assert.ok(snapshots[3].every(sample => sample === 504));
});
