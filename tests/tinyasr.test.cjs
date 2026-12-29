const { test } = require('node:test');
const assert = require('node:assert/strict');
const { artifact, packFor } = require('../src/speech/tinyasr/models.ts');
const { createTinyStream } = require('../src/speech/tinyasr/live.ts');
const { AudioAttempt } = require('../src/speech/audio-attempt.ts');
const { SpokenAnswerAttempt } = require('../src/speech/spoken-answer-attempt.ts');
const { speechParts } = require('../src/speech/speech-language.ts');

test('TinyASR maps regional tags to shared packs and rejects invalid build settings', () => {
  assert.equal(packFor('ko-KR').id, 'ko');
  assert.equal(packFor('RU_ru'), packFor('en-US'));
  assert.equal(packFor('uk'), packFor('ru'));
  assert.equal(packFor('ja'), undefined);
  const valid = { url: 'https://example.org/model.gz', archiveSize: 1, size: 2, hash: 'a'.repeat(64), archiveHash: 'b'.repeat(64) };
  assert.equal(artifact('ko', JSON.stringify(valid)).size, 2);
  for (const change of [{ url: 'http://example.org' }, { size: -1 }, { archiveHash: 'x' }]) {
    assert.equal(artifact('ko', JSON.stringify({ ...valid, ...change })), null);
  }
  assert.equal(artifact('ko', '{'), null);
});

test('preview never grades, confirmed words can be replaced and repetitions count separately', () => {
  const attempt = new SpokenAnswerAttempt(speechParts('go go', 'en'), ['go go'], 'en');
  const update = confirmedText => attempt.observe({ segment: 0, text: 'go go', confirmedText });
  assert.deepEqual(update(''), { confirmed: [], grade: null });
  assert.deepEqual(update('go'), { confirmed: [0], grade: null });
  assert.deepEqual(update('go'), { confirmed: [0], grade: null });
  assert.deepEqual(update('go go'), { confirmed: [0, 1], grade: null });
  assert.deepEqual(update('stay'), { confirmed: [], grade: null });
  assert.equal(attempt.finish(['stay']).verdict, 'miss');
  const single = new SpokenAnswerAttempt(speechParts('cat', 'en'), ['cat'], 'en');
  assert.equal(single.observe({ text: 'cat', segment: 0, confirmedText: '' }).grade, null);
  assert.equal(single.finish([]), null);
});

const render = words => words.map(w => w.text).join(' ');
const commit = text => ({ type: 'commit', words: [{ text }] });
const partial = text => ({ type: 'partial', open: [], tail: [{ text }] });
const tick = () => new Promise(resolve => setImmediate(resolve));

test('stream serializes owned chunks, replaces previews, drains once and never resends audio', async () => {
  const calls = [], updates = [];
  const stream = createTinyStream({
    async push(bytes) {
      calls.push([bytes.length, bytes[0]]);
      return calls.length === 1 ? [commit('go'), partial('one')] : [partial('two')];
    },
    async finish() { calls.push('finish'); return [commit('go')]; },
    async close() { calls.push('close'); },
  }, render, u => updates.push(u), assert.fail, () => calls.push('release'));
  const pcm = new Uint8Array(32002).fill(7);
  stream.pushAudio(pcm.buffer);
  pcm.fill(0);
  await tick();
  assert.deepEqual(updates.map(u => [u.text, u.confirmedText]), [['go one', 'go'], ['go two', 'go']]);
  const final = stream.finish(pcm.buffer);
  assert.equal(final, stream.finish(pcm.buffer));
  assert.deepEqual(await final, { candidates: ['go go'] });
  await Promise.all([stream.close(), stream.close()]);
  assert.deepEqual(calls, [[32000, 7], [2, 7], 'finish', 'close', 'release']);
});

test('cancellation suppresses late updates and drops pending audio before release', async () => {
  const job = Promise.withResolvers();
  let pushes = 0;
  const stream = createTinyStream({
    push() { pushes++; return job.promise; },
    finish: assert.fail, close: async () => {},
  }, render, assert.fail, assert.fail, () => {});
  stream.pushAudio(new ArrayBuffer(16));
  stream.pushAudio(new ArrayBuffer(16));
  await tick();
  const closed = stream.close();
  job.resolve([commit('late')]);
  await closed;
  assert.equal(pushes, 1);
});

test('replace supersedes previous commits and a preview alone yields no candidate', async () => {
  for (const words of [[], [{ text: 'corrected' }]]) {
    const stream = createTinyStream({
      async push() { return words.length ? [commit('old')] : [partial('old')]; },
      async finish() { return words.length ? [{ type: 'replace', words }] : []; },
      async close() {},
    }, render, assert.fail, assert.fail, () => {});
    stream.pushAudio(new ArrayBuffer(8));
    assert.deepEqual((await stream.finish()).candidates, words.length ? ['corrected'] : []);
    await stream.close();
  }
});

test('recording and recognition share the same final truncated chunk', () => {
  const audio = new AudioAttempt(false, false);
  audio.push(new ArrayBuffer(191998));
  assert.equal(audio.push(new ArrayBuffer(256)), true);
  assert.equal(audio.lastChunk.byteLength, 2);
});
