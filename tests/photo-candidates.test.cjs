const { pairKey } = require('../src/vocabulary/import/import-row.ts');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { preparePhotoReview, checkCandidates, applySelection } = require('../src/vocabulary/import/photo/candidates.ts');

function line(text, y, x = 0.1) {
  return { text, bounds: { x, y, width: 0.3, height: 0.05 }, confidence: 0.8 };
}

test('photo entries preserve phrases, mixed scripts and source fragments in reading order', () => {
  const review = preparePhotoReview([
    line('• K-pop 콘서트', 0.5), line('02) 아침을   먹다 — завтракать', 0.2),
    line('1. 학교'.normalize('NFD'), 0.1), line('학교', 0.6), line('3시 30분', 0.3),
    line('① Wi-Fi 비밀번호', 0.4), line('3.5킬로미터', 0.7),
  ]);
  assert.deepEqual(review.rows.map(row => row.text),
    ['학교', '아침을 먹다', '3시 30분', 'Wi-Fi 비밀번호', 'K-pop 콘서트', '3.5킬로미터']);
  assert.equal(review.rows[1].source, '02) 아침을   먹다 — завтракать');
  assert.equal(review.source.split('\n').length, 7);
});

test('photo import keeps headers, prose and uncertain translations in the source', () => {
  const texts = ['어휘', '학교 — 교실', '저는 학생입니다.', '학교 школа', '학생 | student', 'English'];
  const review = preparePhotoReview(texts.map((text, i) => line(text, i / 10)));
  assert.deepEqual(review.rows.map(row => row.text), ['학생']);
  assert.equal(review.source, texts.join('\n'));
  assert.deepEqual(preparePhotoReview([]), { rows: [], source: '', ambiguous: false });
});

test('Korean columns require a crop while a separate translation column is safe', () => {
  const school = line('학교', 0.1);
  const twoColumns = preparePhotoReview([school, line('가방', 0.105, 0.6)]);
  assert.equal(twoColumns.ambiguous, true);
  assert.deepEqual(twoColumns.rows, []);
  assert.equal(twoColumns.source, '학교\n가방');
  assert.equal(preparePhotoReview([school, line('school', 0.1, 0.6)]).rows[0].text, '학교');
});

test('edits recheck duplicates, Korean text and selection order', () => {
  const rows = ['학교', 'ABC 수업', 'abc 수업', 'abc', '아침을 먹다'].map((text, id) => ({ id, text, source: text, selected: true }));
  const existing = new Set([pairKey({ text: '학교', translation: 'school' })]);
  rows[0].translation = 'school';
  const result = checkCandidates(rows, existing);
  assert.deepEqual(result.map(row => row.issue), ['deck', undefined, 'duplicate', 'language', undefined]);
  assert.deepEqual(result.filter(row => row.checked).map(row => row.id), [1, 4]);
  rows[1].selected = false;
  rows[0].text = '가방';
  assert.deepEqual(checkCandidates(rows, existing).filter(row => row.checked).map(row => row.id), [0, 2, 4]);
});

test('deselecting an edited word does not automatically select its duplicate', () => {
  const existing = new Set();
  const rows = applySelection([0, 1].map(id => ({ id, text: '학교', source: '', selected: true })), existing);
  rows[0].selected = false;
  assert.equal(checkCandidates(rows, existing).some(row => row.checked), false);
  rows[1].selected = true;
  assert.equal(checkCandidates(rows, existing)[1].checked, true);
});

test('adding disjoint photo fragments preserves their order and existing translations', () => {
  const { appendWords, checkPhotoFragment } = require('../src/vocabulary/import/photo/draft.ts');
  const first = '아침을 먹다';
  const second = '학교에 가다';
  const draft = [{ ...appendWords([], [first], 0)[0], translation: 'have breakfast' }];
  assert.equal(checkPhotoFragment(second, draft), undefined);
  const updated = appendWords(draft, [second], 1);
  assert.deepEqual(updated.map(word => [word.text, word.translation]),
    [[first, 'have breakfast'], [second, '']]);
  assert.equal(checkPhotoFragment(first.normalize('NFD'), updated), undefined);
  assert.equal(checkPhotoFragment('도서관', updated), undefined);
  assert.equal(checkPhotoFragment(second, updated), 'draft');
  assert.equal(checkPhotoFragment('page 1', updated), 'language');
  assert.equal(checkPhotoFragment('커피', Array(5000).fill(draft[0])), 'limit');
});
