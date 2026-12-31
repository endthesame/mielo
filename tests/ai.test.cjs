const { pairKey } = require('../src/vocabulary/import/import-row.ts');
const test = require('node:test');
const assert = require('node:assert/strict');
const { AiBatchError, buildRequest, endpoint, readOutput } = require('../src/ai/providers.ts');
const { translateTask, byId, translationResult } = require('../src/ai/tasks.ts');
const { parseVocabulary, recentSuggestions, vocabularyTask } = require('../src/ai/generate.ts');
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

test('truncated responses suggest smaller batches without accepting partial JSON', () => {
  for (const [provider, output] of [
    ['gemini', { status: 'incomplete' }],
    ['claude', { stop_reason: 'max_tokens' }],
    ['custom', { choices: [{ finish_reason: 'length', message: { content: '{"items":[]}' } }] }],
  ]) {
    assert.throws(() => readOutput({ ...custom, provider }, output), AiBatchError);
  }
  const malformed = { choices: [{ finish_reason: 'stop', message: { content: '{' } }] };
  assert.throws(() => readOutput(custom, malformed), /Could not read the AI response/);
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
  const draft = parseVocabulary(output, 3, true, new Set([pairKey(output.items[0])])).rows;
  assert.deepEqual(draft.map(row => row.text), ['집', '집', '책']);
  assert.equal(draft[0].example.text, '집 앞에 있어요.');
  assert.equal(draft[2].example, undefined);
  assert.equal(parseVocabulary(output, 1, false, new Set()).rows[0].example, undefined);
  assert.throws(() => parseVocabulary({status:'language_conflict', items:[]}, 1, false, new Set()));
});

test('follow-up requests exclude every valid suggestion, including duplicates, without sharing the deck', () => {
  const existing = new Set(Array.from({ length: 1000 }, (_, i) => pairKey({ text: 'word' + i, translation: 'meaning' })));
  const items = Array.from({ length: 100 }, (_, i) => ({ text: 'word' + (930 + i), translation: 'meaning' }));
  const batch = parseVocabulary({ status: 'ok', items }, 100, false, existing);
  assert.equal(batch.rows.length, 30);
  assert.equal(batch.duplicates, 70);
  const recent = recentSuggestions([], batch.terms);
  const followUp = vocabularyTask(pair, { examples: false }, 70, recent);
  assert.deepEqual(followUp.input.excludedTerms, items.map(item => item.text));
  assert.equal(followUp.input.count, 70);
  assert.equal(existing.size, 1000);
});

test('duplicate-only answers still produce a bounded, normalized exclusion list', () => {
  const items = ['Word', 'word', 'Ｗord'].map(text => ({ text, translation: 'meaning' }));
  const batch = parseVocabulary({ status: 'ok', items }, 3, false, new Set([pairKey(items[0])]));
  assert.equal(batch.rows.length, 0);
  assert.equal(batch.duplicates, 3);
  assert.deepEqual(recentSuggestions(['WORD'], batch.terms), ['Ｗord']);
  const terms = Array.from({ length: 400 }, (_, i) => 'item' + i);
  assert.deepEqual(recentSuggestions([], terms), terms.slice(-300));
  const long = terms.map(term => term + '"'.repeat(450));
  const recent = recentSuggestions([], long);
  assert.equal(recent.at(-1), long.at(-1));
  assert.ok(JSON.stringify(recent).length <= 12001);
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

test('a failed second batch keeps completed cards and only offers a smaller retry for batch errors', async () => {
  const { generateVocabulary } = require('../src/ai/generate.ts');
  const { AiError } = require('../src/ai/providers.ts');
  for (const failure of [new AiBatchError('truncated'), new AiBatchError('timeout'),
    new AiError('Check your API balance or try again later.', 30), new AiError('Could not read the AI response. Try again.')]) {
    const sent = [], saved = [];
    let retry;
    await assert.rejects(generateVocabulary({
      pair, plan: { examples: false }, size: 5, amount: 9, terms: [],
      existing: [{ text: '눈', translation: 'глаз' }], signal: new AbortController().signal,
      send: async task => {
        sent.push(task.input);
        if (sent.length === 2) throw failure;
        return { status: 'ok', items: [{ text: '눈', translation: 'снег' }, { text: '눈', translation: 'ГЛАЗ' }] };
      },
      onRetrySize: size => { retry = size; },
      onBatch: (progress, rows) => saved.push({ progress, rows }),
    }), e => e === failure);
    assert.deepEqual(sent.map(input => input.count), [5, 4]);
    assert.deepEqual(sent[1].excludedTerms, ['눈']);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].rows[0].translation, 'снег');
    assert.equal(saved[0].progress.missing, 8);
    assert.equal(saved[0].progress.duplicates, 1);
    assert.equal(retry, failure instanceof AiBatchError ? 2 : undefined);
  }
});

test('short responses never trigger an extra request and cancellation ignores late results', async () => {
  const { generateVocabulary } = require('../src/ai/generate.ts');
  for (const cancel of [true, false]) {
    const controller = new AbortController();
    const results = [];
    let sent = 0;
    await generateVocabulary({
      pair, plan: { examples: false }, size: 3, amount: 9, terms: [], existing: [], signal: controller.signal,
      send: async () => {
        if (++sent === 2 && cancel) controller.abort();
        return { status: 'ok', items: [{ text: '눈', translation: String(sent) }] };
      },
      onRetrySize: () => assert.fail(), onBatch: progress => results.push(progress.missing),
    });
    assert.equal(sent, cancel ? 2 : 3);
    assert.deepEqual(results, cancel ? [8] : [8, 7, 6]);
  }
});

test('a generated example survives missing, repeated and invalid focus suggestions', () => {
  const { draftExample, exampleResult } = require('../src/ai/examples.ts');
  const draft = (sentence, focus) => draftExample('en', 'go',
    exampleResult.parse({ sentence, translation: 'Пример', focus }));
  assert.deepEqual(draft('She went home.', 'went').gap, { start: 4, end: 8 });
  assert.equal(draft('She went home.', 'we').gap, null);
  assert.equal(draft('She went home.', undefined).gap, null);
  assert.equal(draft('I went, then went back.', 'went').gap, null);
  assert.deepEqual(draft('Please go home.', 'home').gap, { start: 7, end: 9 });
});
