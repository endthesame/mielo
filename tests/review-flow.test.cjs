const { test } = require('node:test');
const assert = require('node:assert/strict');
const { initialReviewFlow, reviewFlowReducer } = require('../src/review/review-flow.ts');

test('оба варианта самооценки показывают ответ без выбора оценки FSRS', () => {
  for (const choice of ['remembered', 'not-remembered']) {
    const result = reviewFlowReducer(initialReviewFlow, { type: 'self-assessment', choice });
    assert.equal(result.revealed, true);
    assert.equal(result.recall, choice);
    assert.equal(result.automaticMatch, null);
    assert.equal('rating' in result, false);
  }
});

test('запоздавшее голосовое совпадение не меняет решение пользователя', () => {
  const result = reviewFlowReducer(initialReviewFlow, { type: 'self-assessment', choice: 'not-remembered' });
  assert.deepEqual(reviewFlowReducer(result, { type: 'speech-match', kind: 'exact' }), result);
});

test('повтор ответа сбрасывает состояние карточки', () => {
  const revealed = reviewFlowReducer(initialReviewFlow, { type: 'self-assessment', choice: 'remembered' });
  assert.deepEqual(reviewFlowReducer(revealed, { type: 'reset' }), initialReviewFlow);
});

const { editSession, needsNewAttempt } = require('../src/review/card-edit.ts');

test('editing a word preserves scheduling and only restarts attempts for changed cues or answers', () => {
  const word = { id: 'word', text: '학교', translation: 'школа', reading: null, acceptedAnswers: ['a', 'b'] };
  const card = { ...word, cardId: 'card', vocabularyId: word.id, acceptedAnswers: '["a","b"]',
    imageName: 'photo', exampleWordId: null, stateJson: 'fsrs' };
  const other = { ...card, cardId: 'other', vocabularyId: 'other-word' };
  const session = { mode: 'spaced', limited: true, cards: [other, card] };
  const edited = editSession(session, { ...word, meaningNote: 'note', acceptedAnswers: ['b', 'a'] },
    { examples: [{ text: '학교에 가요.' }] });
  assert.equal(edited.cards[0], other);
  assert.equal(edited.limited, true);
  assert.equal(edited.cards[1].stateJson, 'fsrs');
  assert.equal(edited.cards[1].exampleWordId, word.id);
  assert.equal(edited.cards[1].meaningNote, 'note');
  assert.equal(needsNewAttempt(card, edited.cards[1]), false);
  for (const change of [{ text: '학생' }, { translation: 'school' }, { reading: 'hakgyo' }, { acceptedAnswers: ['c'] }]) {
    const next = editSession(session, { ...word, ...change }, {});
    assert.equal(needsNewAttempt(card, next.cards[1]), true);
  }
  const practice = editSession({ mode: 'practice', cards: [card] }, word, { image: null });
  assert.equal(practice.cards[0].imageName, null);
  assert.equal(needsNewAttempt(card, practice.cards[0]), true);
  assert.equal(card.imageName, 'photo');
});
