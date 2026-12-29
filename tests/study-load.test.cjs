const test = require('node:test');
const assert = require('node:assert/strict');
const { combineCounts, localDay, parseLimit, parseStart, planRound } = require('../src/review/study-load.ts');

test('one library budget is applied after combining decks', () => {
  const row = { due: 0, fresh: 100, unseen: 100, invalid: 0, nextAt: null };
  const shared = { limit: 10, used: 7 };
  assert.equal(planRound(row, shared).size, 3);
  assert.equal(planRound(combineCounts([row, row]), shared).size, 3);
  assert.equal(planRound(row, { ...shared, used: 11 }).size, 0);
  assert.equal(planRound(row, { ...shared, limit: 20 }).size, 13);
  assert.equal(planRound(row, null).size, 0);
  assert.equal(planRound(row, null, 'all').size, 0);
  assert.equal(parseStart('bad'), 'normal');
  assert.equal(parseLimit('bad'), 10);
  assert.equal(parseLimit('0'), 0);
});

test('round size and daily limit are independent, reviews never consume new slots', () => {
  const normal = { limit: 10, used: 0 };
  const mixed = { due: 8, fresh: 300 };
  assert.deepEqual(planRound(mixed, normal), { reviews: 8, fresh: 10, size: 18, available: 10 });
  assert.equal(planRound(mixed, normal, 'all').size, 308);
  assert.equal(planRound(mixed, normal, 'reviews').size, 8);
  assert.equal(planRound(mixed, { limit: 0, used: 0 }).size, 8);
  assert.equal(planRound(mixed, null).size, 8);
  assert.equal(planRound({ due: 45, fresh: 300 }, normal).fresh, 0);
  for (const fresh of [0, 1, 21, 5000]) {
    const row = { due: 0, fresh };
    assert.equal(planRound(row, { limit: 'unlimited', used: 40 }).size, Math.min(20, fresh));
    assert.equal(planRound(row, { limit: 10, used: 10 }, 'extra').size, Math.min(5, fresh));
  }
});

test('daily boundaries follow calendar midnights across time zones and DST', () => {
  const original = process.env.TZ;
  try {
    process.env.TZ = 'America/New_York';
    for (const [month, day, hours] of [[2, 8, 23], [10, 1, 25]]) {
      const [from, to] = localDay(new Date(2026, month, day, 12));
      assert.equal(Date.parse(to) - Date.parse(from), hours * 3600000);
    }
    process.env.TZ = 'Asia/Seoul';
    assert.equal(localDay(new Date('2026-01-01T15:00Z'))[0], '2026-01-01T15:00:00.000Z');
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});
