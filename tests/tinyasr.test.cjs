const { test } = require('node:test');
const assert = require('node:assert/strict');
const { artifact, packFor, recognitionCode, tinyLanguages } = require('../src/speech/tinyasr/models.ts');
const { createTinyStream } = require('../src/speech/tinyasr/live.ts');
const { AudioAttempt } = require('../src/speech/audio-attempt.ts');
const { SpokenAnswerAttempt } = require('../src/speech/spoken-answer-attempt.ts');
const { speechParts } = require('../src/speech/speech-language.ts');

test('TinyASR maps regional tags to shared packs and rejects invalid build settings', () => {
  assert.equal(packFor('ko-KR').id, 'ko');
  assert.equal(packFor('RU_ru'), packFor('en-US'));
  assert.equal(packFor('uk'), packFor('ru'));
  assert.equal(packFor('pl'), undefined);
  const valid = { url: 'https://example.org/model.gz', archiveSize: 1, size: 2, hash: 'a'.repeat(64), archiveHash: 'b'.repeat(64) };
  assert.equal(artifact('ko', JSON.stringify(valid)).size, 2);
  for (const change of [{ url: 'http://example.org' }, { size: -1 }, { archiveHash: 'x' }]) {
    assert.equal(artifact('ko', JSON.stringify({ ...valid, ...change })), null);
  }
  assert.equal(artifact('ko', '{'), null);
});

test('all 12 languages resolve, including both Chinese scripts and shared English packs', () => {
  assert.equal(tinyLanguages.length, 12);
  for (const [id, tags] of Object.entries({
    ja: ['ja-JP'], zh: ['zh-Hans', 'zh-TW'], 'fr-de': ['de-DE', 'fr'],
    'en-es-it-pt': ['es-MX', 'pt-BR', 'it'], ar: ['ar-EG'],
  })) {
    for (const tag of tags) assert.equal(packFor(tag).id, id);
  }
  assert.equal(recognitionCode('zh'), 'zh-Hans');
  assert.equal(recognitionCode('zh_TW'), 'zh-Hant');
  assert.equal(recognitionCode('zh-Hans-HK'), 'zh-Hans');
  assert.equal(recognitionCode('de-AT'), 'de');
  const latin = packFor('es');
  assert.equal(packFor('en', p => p === latin), latin);
  assert.equal(packFor('en', () => true, latin), latin);
  assert.equal(packFor('ru', () => true, latin), packFor('ru'));
});

test('preview never grades, confirmed words can be replaced and repetitions count separately', () => {
  const attempt = new SpokenAnswerAttempt(speechParts('go go', 'en'), ['go go'], 'en');
  const update = confirmedText => attempt.observe({ segment: 0, text: 'go go', confirmedText });
  assert.deepEqual(update(''), { confirmed: [], grade: null });
  assert.deepEqual(update('go'), { confirmed: [0], grade: null });
  assert.deepEqual(update('go'), { confirmed: [0], grade: null });
  assert.equal(update('go go').grade.verdict, 'exact');
  assert.deepEqual(update('stay'), { confirmed: [], grade: null });
  assert.equal(attempt.finish(['stay']).verdict, 'miss');
  const single = new SpokenAnswerAttempt(speechParts('cat', 'en'), ['cat'], 'en');
  assert.equal(single.observe({ text: 'cat', segment: 0, confirmedText: '' }).grade, null);
  assert.equal(single.finish([]), null);
  const heard = single.observe({ text: 'cat dog', segment: 0, confirmedText: 'cat' });
  assert.equal(heard.grade.verdict, 'exact');
  assert.equal(heard.grade.transcript, 'cat');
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

test('last confirmed word ends an out-of-order answer without waiting for finish', async () => {
  const answer = new SpokenAnswerAttempt(speechParts('red car', 'en'), ['red car'], 'en');
  const grades = [];
  let closed = 0;
  const stream = createTinyStream({
    async push(bytes) { return bytes[0] ? [commit('red')] : [commit('car'), partial('red')]; },
    finish: assert.fail,
    async close() { closed++; },
  }, render, update => {
    const { grade } = answer.observe(update);
    if (grade) { grades.push(grade); void stream.close(); }
  }, assert.fail, () => {});
  stream.pushAudio(new ArrayBuffer(2));
  await tick();
  assert.equal(grades.length, 0);
  stream.pushAudio(new Uint8Array([1, 0]).buffer);
  await tick();
  assert.equal(grades.length, 1);
  assert.equal(grades[0].transcript, 'car red');
  assert.equal(closed, 1);
});

const { languageOptions } = require('../src/settings/tiny-language-options.ts');

test('TinyASR picker offers English once and hides all installed languages even across packs', () => {
  const east = { pack: packFor('ru'), info: { installed: 0, ready: false, download: 30 } };
  const west = { pack: packFor('es'), info: { installed: 0, ready: false, download: 40 } };
  const choices = languageOptions([east, west]);
  assert.deepEqual(choices.filter(option => option.code === 'en'), [{ code: 'en', pack: east.pack, bytes: 30 }]);
  const ready = { installed: 50, ready: true, download: 0 };
  assert.deepEqual(languageOptions([east, { ...west, info: ready }]).map(item => item.code), ['ru', 'uk']);
  assert.deepEqual(languageOptions([{ ...east, info: ready }, { ...west, info: ready }]), []);
});

test('TinyASR picker skips unavailable models and preserves the remaining download size for repairs', () => {
  const options = languageOptions([
    { pack: packFor('ru'), info: { installed: 0, ready: false, download: null } },
    { pack: packFor('es'), info: { installed: 50, ready: false, download: 2 } },
  ]);
  assert.deepEqual(options.map(item => item.code), ['en', 'es', 'it', 'pt']);
  assert.ok(options.every(item => item.bytes === 2));
});
