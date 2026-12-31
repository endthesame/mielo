const { test } = require('node:test');
const assert = require('node:assert/strict');
const { exampleParts } = require('../src/vocabulary/example.ts');
const { initialExample } = require('../src/review/example-selection.ts');

test('choose a random example once and keep it by ID even if examples move', t => {
  const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  t.mock.method(Math, 'random', () => 0.99);
  assert.equal(initialExample([]), null);
  assert.equal(initialExample(items.slice(0, 1)), 0);
  assert.equal(initialExample(items), 2);
  assert.equal(initialExample(items, 'deleted'), 2);
  assert.equal(initialExample(items, 'a'), 0);
  assert.equal(initialExample([items[2], items[1]], 'c'), 0);
});

test('use the Korean corpus highlight before the wider inflected gap and preserve UTF-16 offsets', () => {
  const example = { text: '📚 공부해요.', gap: { start: 3, end: 7 }, corpus: { highlight: { start: 3, end: 5 } } };
  assert.deepEqual(exampleParts(example, '공부하다', 'ko'), { before: '📚 ', answer: '공부', after: '해요.' });
  assert.equal(exampleParts({ ...example, corpus: null }, '공부하다', 'ko').answer, '공부해요');
});

test('highlight a unique expression and skip ambiguous, partial or malformed matches', () => {
  assert.equal(exampleParts({ text: 'Please take care.' }, 'Take care', 'en').answer, 'take care');
  assert.equal(exampleParts({ text: 'Go, go!' }, 'go', 'en'), null);
  assert.equal(exampleParts({ text: 'A catfish.' }, 'cat', 'en'), null);
  assert.equal(exampleParts({ text: 'A cat.', gap: { start: 1, end: 99 } }, 'cat', 'en'), null);
});
