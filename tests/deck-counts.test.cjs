const test = require('node:test');
const assert = require('node:assert/strict');
const { loadDeckCounts } = require('../src/decks/deck-counts.ts');

test('ошибка счётчика одной колоды не скрывает другие значения', async () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  const originalError = console.error;
  console.error = () => {};
  try {
    const now = new Date('2026-01-01T00:00:00Z');
    const repository = {
      listCounts: async () => { throw new Error('Batch unavailable'); },
      getCounts: async () => { throw new Error('Unavailable'); },
      countDue: async (id, time) => {
        assert.equal(time, now);
        if (id === 'a') throw new Error('Ошибка счётчика');
        return 0;
      },
      countWords: async (id) => {
        if (id === 'b') throw new Error('Ошибка счётчика');
        return 5;
      },
    };
    const result = await loadDeckCounts(repository, [{ id: 'a' }, { id: 'b' }], now);
    assert.deepEqual(result, { a: { due: null, words: 5 }, b: { due: 0, words: null } });
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('library requests statistics once, skipping an empty library', async () => {
  const now = new Date();
  let calls = 0;
  const repository = {
    async listCounts(time) {
      assert.equal(time, now);
      calls++;
      return [{ id: 'b', words: 4, due: 2 }, { id: 'a', words: 2, due: 0 }];
    },
  };
  assert.deepEqual(await loadDeckCounts(repository, [], now), {});
  const result = await loadDeckCounts(repository, [{ id: 'a' }, { id: 'b' }], now);
  assert.deepEqual(result, { a: { words: 2, due: 0 }, b: { words: 4, due: 2 } });
  assert.equal(calls, 1);
});
