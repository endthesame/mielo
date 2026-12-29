const { test } = require('node:test');
const assert = require('node:assert/strict');
const { matchLiveAnswer } = require('../src/review/live-match.ts');

test('точное и ограниченное нечёткое совпадение без совпадения по началу слова', () => {
  assert.equal(matchLiveAnswer('  食べる。 ', ['食べる', 'たべる']), 'exact');
  assert.equal(matchLiveAnswer('たべる', ['食べる', 'たべる']), 'exact');
  assert.equal(matchLiveAnswer('heloo', ['hello']), 'fuzzy');
  assert.equal(matchLiveAnswer('hell', ['hello']), null);
  assert.equal(matchLiveAnswer('사과', ['사과']), 'exact');
  assert.equal(matchLiveAnswer('사가', ['사과']), null);
  assert.equal(matchLiveAnswer('...', ['hello']), null);
});
