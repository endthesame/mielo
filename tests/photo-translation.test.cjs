const { ImportIndex } = require('../src/vocabulary/import/import-row.ts');
const test = require('node:test');
const assert = require('node:assert/strict');
const { appendWords, prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
const {
  applyDraftTranslations, canTranslateDraftWord, editDraftWord, undoDraftTranslations,
} = require('../src/vocabulary/import/photo/draft-translation.ts');

test('only valid untranslated photo rows are eligible and a partial result leaves the rest available to fill', () => {
  const rows = appendWords([], ['학교', '사과', '책', '학교', '도서관', 'hello'], 0);
  rows[1] = editDraftWord(rows[1], { translation: 'яблоко' });
  const existing = new ImportIndex([{ text: '도서관', translation: 'library' }]);
  const pending = prepareDraft(rows, existing).rows.filter(canTranslateDraftWord);
  assert.deepEqual(pending.map(row => row.text), ['학교', '책', '도서관']);

  const updated = applyDraftTranslations(rows, new Map(pending.map(row => [row.id, row])), new Map([
    [0, ' школа '], [1, 'another meaning'],
  ]), 'operation-1');
  const saved = prepareDraft(updated, existing);
  assert.deepEqual(saved.ready.map(row => row.translation), ['школа', 'яблоко']);
  assert.equal(saved.remaining.find(row => row.id === 2).translation, '');
  assert.deepEqual(prepareDraft(saved.remaining, new ImportIndex(saved.ready)).rows
    .filter(canTranslateDraftWord).map(row => row.id), [2, 3, 4]);
});

test('late photo translations preserve manual edits, cleared inputs and newly added rows', () => {
  const rows = appendWords([], ['학교', '책', '사과', '커피'], 0);
  const originals = new Map(rows.map(row => [row.id, row]));
  const changed = [
    editDraftWord(rows[0], { translation: 'my translation' }),
    editDraftWord(editDraftWord(rows[1], { text: '책을 읽다' }), { text: '책' }),
    editDraftWord(editDraftWord(rows[2], { translation: 'apple' }), { translation: '' }),
  ];
  const current = appendWords(changed, ['커피'], 4);
  const results = new Map([[0, 'school'], [1, 'book'], [2, 'apple'], [3, 'coffee']]);
  assert.strictEqual(applyDraftTranslations(current, originals, results, 'operation-1'), current);
});

test('undo only clears machine translations from the last run which the user has left intact', () => {
  const rows = appendWords([], ['학교', '책', '사과'], 0);
  const originals = new Map(rows.map(row => [row.id, row]));
  const first = applyDraftTranslations(rows, originals, new Map([[0, 'school']]), 'first');
  const second = applyDraftTranslations(first, originals, new Map([[1, 'book'], [2, 'apple']]), 'second');
  second[1] = editDraftWord(second[1], { translation: 'textbook' });
  assert.deepEqual(undoDraftTranslations(second, 'second').map(row => row.translation), ['school', 'textbook', '']);
  assert.equal(editDraftWord(second[2], { text: '배' }).translation, '');
  assert.equal(editDraftWord(second[1], { text: '교과서' }).translation, 'textbook');
});
