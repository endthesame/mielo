const test = require('node:test');
const assert = require('node:assert/strict');
const { buildRequest, endpoint, readOutput } = require('../src/ai/providers.ts');
const { translateTask, byId, translationResult } = require('../src/ai/tasks.ts');
const { parseVocabulary, vocabularyTask } = require('../src/ai/generate.ts');
const { readExtraction } = require('../src/ai/extract.ts');
const { cropPixels } = require('../src/vocabulary/import/photo/photo-geometry.ts');
const items = [{ id: '1', text: '물' }, { id: '2', text: '집' }];
const pair = { source: 'ko', target: 'ru' };
const custom = { provider: 'custom', model: 'test', base: 'https://example.org/api/v1/', strict: true };
test('AI endpoint keeps the version prefix and rejects credentials, queries and non-HTTPS', () => {
  assert.equal(endpoint(custom), 'https://example.org/api/v1/chat/completions');
  for (const base of ['http://example.org', 'https://key@example.org', 'https://example.org?key=x', 'https://example.org/#x']) {
    assert.throws(() => endpoint({ ...custom, base }));
  }
});

test('each provider sends a schema and keeps credentials out of the prompt', () => {
  const task = translateTask(pair, items, 'simple');
  const content = [{ type: 'text', text: '{"items":[]}' }];
  for (const [provider, output] of [
    ['gemini', { status: 'completed', steps: [{ type: 'model_output', content }] }],
    ['claude', { stop_reason: 'end_turn', content }],
    ['custom', { choices: [{ finish_reason: 'stop', message: { content: content[0].text } }] }],
  ]) {
    const config = { ...custom, provider };
    const request = buildRequest(config, 'test-secret', task);
    assert.ok(!request.body.includes('test-secret'));
    assert.ok(request.body.includes('"additionalProperties":false'));
    assert.deepEqual(readOutput(config, output), { items: [] });
    assert.throws(() => readOutput(config, {}));
  }
});

test('translation rejects duplicate or unknown identifiers without losing independent results', () => {
  const output = { items: [{ id: '2', translation: 'дом' }, { id: '1', translation: 'вода' }, { id: '1' }, { id: '3', translation: 'чай' }] };
  assert.deepEqual([...byId(output, items, translationResult).keys()], ['2']);
});

test('generation has separate schemas and preserves valid pairs without usable examples', () => {
  for (const examples of [true, false]) {
    const schema = vocabularyTask(pair, { examples }, 2, []).schema;
    assert.equal('example' in schema.properties.items.items.properties, examples);
  }
  const output = { status: 'ok', items: [
    { text: '물', translation: 'вода' },
    { text: '집', translation: 'дом', example: { sentence: '집 앞에 있어요.', translation: 'Я перед домом.', focus: '집' } },
    { text: ' 집 ', translation: 'домой' },
    { text: '책', translation: 'книга', example: { sentence: '' } },
  ] };
  const draft = parseVocabulary(output, 3, true, new Set(['물']));
  assert.deepEqual(draft.map(row => row.text), ['집', '책']);
  assert.equal(draft[0].example.text, '집 앞에 있어요.');
  assert.equal(draft[1].example, undefined);
  assert.equal(parseVocabulary(output, 1, false, new Set())[0].example, undefined);
  assert.throws(() => parseVocabulary({status:'language_conflict', items:[]}, 1, false, new Set()));
});

test('OCR mode excludes invented phrases and image mode flags uncertain matches', () => {
  const entry = { text: 'hola', translation: 'привет', lineId: '0', review: true };
  const output = { items: [entry, { ...entry, text: 'otro' }], hasMore: false };
  const fromText = readExtraction(output, ['hola mundo'], false);
  assert.equal(fromText.rows.length, 1);
  assert.equal(fromText.rows[0].translation, '');
  assert.equal(fromText.rows[0].selected, false);
  assert.equal(readExtraction(output, [], true).rows[0].translation, 'привет');
  assert.throws(() => readExtraction(output, ['adiós'], true));
});

test('outgoing image crop stays within the selected edges or fails closed', () => {
  const image = { width: 401, height: 600 };
  assert.deepEqual(cropPixels(image, { x: .1, y: .25, width: .5, height: .5 }),
    { originX: 41, originY: 150, width: 199, height: 300 });
  assert.throws(() => cropPixels(image, { x: .9, y: 0, width: .5, height: 1 }));
  assert.throws(() => cropPixels(image, { x: 0, y: 0, width: 0, height: 1 }));
});
