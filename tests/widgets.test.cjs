const test = require('node:test');
const assert = require('node:assert/strict');
const { boundedWord, currentSlot, rotationAnchor, defaults, parseSettings, reserveModes } = require('../src/widgets/rotation.ts');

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

test('upgrade keeps Lock Screen choices and sets independent Home Screen defaults', () => {
  const saved = { deckId: 'd', lock: true, translate: false, minutes: 60 };
  const migrated = parseSettings(JSON.stringify(saved));
  assert.deepEqual(migrated.display, {
    lockScreen: { translate: false, fit: true },
    square: { translate: true, fit: true },
    wide: { translate: true, fit: false },
  });
  assert.equal(parseSettings(JSON.stringify({ ...saved, fitLock: false })).display.lockScreen.fit, false);
  assert.equal(parseSettings(JSON.stringify({ ...saved, fitLock: 'false' })).display.lockScreen.fit, true);
});

test('each family keeps its options and only enabled filters request reserve lists', () => {
  const settings = { ...defaults, deckId: 'd', lock: true, display: {
    wide: { translate: false, fit: true },
    square: { translate: true, fit: false },
    lockScreen: { translate: true, fit: true },
  }};
  assert.deepEqual(parseSettings(JSON.stringify(settings)), settings);
  assert.deepEqual(reserveModes(settings), new Set([true, false]));
  assert.deepEqual(reserveModes({ ...settings, lock: false }), new Set([false]));
  assert.deepEqual(reserveModes({ ...defaults, lock: true }), new Set([true]));
});

test('bounded widget strings distinguish truncated translations from complete Unicode text', () => {
  const text = '😀'.repeat(160);
  const word = boundedWord({ id: 'a', text, translation: '가'.repeat(161) });
  assert.equal(word.text, text);
  assert.equal(word.clippedText, undefined);
  assert.equal(word.clippedTranslation, true);
  assert.equal(word.translation, '가'.repeat(160) + '…');
});
