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

test('Korean columns stay available for manual review while a separate translation column is safe', () => {
  const school = line('학교', 0.1);
  const twoColumns = preparePhotoReview([school, line('가방', 0.105, 0.6)]);
  assert.equal(twoColumns.ambiguous, true);
  assert.deepEqual(twoColumns.rows.map(row => row.text), ['학교', '가방']);
  assert.ok(twoColumns.rows.every(row => row.uncertain && !row.selected));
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

test('mixed pages keep clear entries and let the user opt into uncertain rows', () => {
  const review = preparePhotoReview([
    line('사과 — яблоко', 0), line('학교', 0.1), line('친구', 0.11, 0.6),
    { ...line('커피 — кофе', 0.3), confidence: 0.21 }, line('집', 0.5),
  ], 'ru');
  assert.deepEqual(review.rows.filter(r => r.selected).map(r => r.text), ['사과', '집']);
  assert.deepEqual(review.rows.filter(r => r.uncertain).map(r => r.text), ['학교', '친구', '커피']);
  assert.equal(review.rows[3].translation, undefined);
});

test('printed translations require one explicit separator and matching script', () => {
  const input = ['눈 — глаз', '눈 — снег', '친구 | friend', '학교 — школа — school', '가방'].map((s, i) => line(s, i / 10));
  assert.deepEqual(preparePhotoReview(input, 'ru').rows.map(r => r.translation),
    ['глаз', 'снег', undefined, undefined, undefined]);
  assert.equal(preparePhotoReview(input, 'en-US').rows.find(r => r.text === '친구').translation, 'friend');
  assert.equal(preparePhotoReview(input, 'es').rows.some(r => r.translation), false);
});

test('repeated clipped markers stay in the source but not in the list or phrase builder', () => {
  const { selectableWords } = require('../src/vocabulary/import/photo/candidates.ts');
  const input = ['1 사과', '1 커피', '3 시', 'K-pop 음악', 'е'].map((s, i) => ({
    ...line(s, i / 10), words: s.split(' ').map((text, index) => ({ text, x: index ? 0.1 : 2e-10 })),
  }));
  assert.deepEqual(selectableWords(input).map(word => word.text), ['사과', '커피', '3', '시', 'K-pop', '음악']);
  const review = preparePhotoReview(input);
  assert.equal(review.rows[0].text, '사과');
  assert.ok(review.source.startsWith('1 사과'));
  assert.equal(preparePhotoReview(input.slice(0, 1)).rows[0].text, '1 사과');
});

test('sentence suggestions are limited to unique contiguous phrases on one line', () => {
  const { selectableWords, selectedSentence } = require('../src/vocabulary/import/photo/candidates.ts');
  const { contextSentence } = require('../src/vocabulary/import/photo/draft.ts');
  const text = '저는 매일 커피를 마셔요.';
  const words = selectableWords([text, '책을 읽어요.'].map((s, i) => ({
    ...line(s, i / 10), words: s.split(' ').map(text => ({ text })),
  })));
  assert.equal(contextSentence('커피를 마셔요', selectedSentence(words, [2,3])), text);
  for (const ids of [[1,3],[2,1],[3,4],[]]) assert.equal(selectedSentence(words, ids), undefined);
  assert.equal(contextSentence('사과', '사과 사과 좋아요.'), undefined);
  assert.equal(contextSentence('사과', '사과 — яблоко.'), undefined);
});

test('photo session retains scan and selection until the photo or area changes', () => {
  const { photoReducer, startPhotoSession, previousStage } = require('../src/vocabulary/import/photo/photo-session.ts');
  let state = startPhotoSession(false);
  const send = action => { state = photoReducer(state, action); };
  assert.equal(previousStage(state), undefined);
  send({type:'photo',photo:{uri:'page1'}});
  const lines = [line('커피', 0.1)];
  send({type:'scan',lines});
  send({type:'open',stage:'compose'});
  send({type:'selection',ids:[2,1]});
  send({type:'review', review:preparePhotoReview(lines)});
  send({type:'cards',confirmed:true});
  assert.equal(state.pendingReview, false);
  assert.equal(state.review.rows[0].selected, false);
  send({type:'open',stage:'add'});
  send({type:'back'});
  assert.equal(state.stage, 'cards');
  send({type:'back'});
  assert.equal(state.stage, 'list');
  send({type:'back'});
  assert.equal(state.stage, 'preview');
  assert.equal(state.lines, lines);
  assert.deepEqual(state.selection, [2,1]);
  send({type:'region',region:{x:0,y:0,width:0.5,height:1}});
  assert.equal(state.lines, undefined);
  assert.equal(state.review, undefined);
  assert.deepEqual(state.selection, []);
  send({type:'photo',photo:{uri:'page2'}});
  assert.equal(state.region, null);
  assert.equal(previousStage(startPhotoSession(true)), undefined);
});
