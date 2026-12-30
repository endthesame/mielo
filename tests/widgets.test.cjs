const test = require('node:test');
const assert = require('node:assert/strict');
const { currentSlot, rotationAnchor, defaults, parseSettings } = require('../src/widgets/rotation.ts');

test('widgets require explicit lock screen consent and a valid interval', () => {
  for (const raw of [undefined, '{', '{"lock":true,"minutes":0,"deckId":"x"}']) {
    assert.deepEqual(parseSettings(raw), defaults);
  }
  assert.equal(parseSettings('{"lock":"true","minutes":60,"deckId":"x"}').lock,false);
});

test('both widget families keep the current word and next deadline across app opens', () => {
  const snapshot = { ...defaults, deckId: 'd', start: 100, words: [{ id:'a' }, { id:'b' }] };
  assert.equal(currentSlot(snapshot, 3699).word.id,'a');
  assert.deepEqual(rotationAnchor(snapshot, snapshot, 3800), {id:'b', start:3700});
  assert.deepEqual(rotationAnchor(snapshot, {...snapshot,minutes:30}, 3800), {id:'b', start:3800});
  assert.deepEqual(rotationAnchor(snapshot, {...snapshot,deckId:'other'}, 3800), {id:'', start:3800});
  assert.equal(currentSlot(snapshot, 7300).word.id, 'a');
  assert.equal(currentSlot({ ...snapshot, more: true }, 7300).word.id, 'b');
  assert.equal(currentSlot({...snapshot, words:[{id:'a'}]}, 3800).word.id,'a');
});

test('existing widgets default to fitting text and preserve an explicit opt-out', () => {
  const saved = { deckId: 'd', lock: true, translate: false, minutes: 60 };
  assert.deepEqual(parseSettings(JSON.stringify(saved)), { ...saved, fitLock: true });
  assert.equal(parseSettings(JSON.stringify({ ...saved, fitLock: false })).fitLock, false);
  assert.equal(parseSettings(JSON.stringify({ ...saved, fitLock: 'false' })).fitLock, true);
});
