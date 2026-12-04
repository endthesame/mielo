const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { createEmptyCard, fsrs, generatorParameters, Rating } = require('ts-fsrs');

const source = readFileSync('src/database/database.ts', 'utf8');
const migrations = [...source.matchAll(/await transaction\.execAsync\(`([\s\S]*?)`\);/g)].map((match) => match[1]);
function migratedThrough(version) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const migration of migrations.slice(0, version)) db.exec(migration);
  return db;
}
test('миграции сохраняют существующие колоды и создают новые таблицы', () => {
  const db = migratedThrough(2);
  db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Японский', 'ja', 'ru', 't', 't', null);
  for (const migration of migrations.slice(2)) db.exec(migration);
  assert.equal(db.prepare('SELECT name FROM decks WHERE id = ?').get('d').name, 'Японский');
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, migrations.length);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name = 'review_logs'").get());
  db.close();
});
test('cloze migration preserves existing examples and allows saving and clearing manual ranges', () => {
  const db = migratedThrough(7);
  try {
    db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'English', 'en', 'ru', 't', 't', null);
    db.prepare(`INSERT INTO vocabulary_items
      (id, deck_id, text, translation, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`).run('w', 'd', 'go', 'идти', 't', 't');
    db.prepare('INSERT INTO examples (id, vocabulary_id, text, translation) VALUES (?, ?, ?, ?)').run('e', 'w', 'She went home.', 'Она ушла домой.');
    for (const migration of migrations.slice(7)) db.exec(migration);
    const read = db.prepare('SELECT text, translation, gap_start, gap_end FROM examples WHERE id = ?');
    const save = db.prepare('UPDATE examples SET gap_start = ?, gap_end = ? WHERE id = ?');
    assert.deepEqual({ ...read.get('e') }, { text: 'She went home.', translation: 'Она ушла домой.', gap_start: null, gap_end: null });
    assert.throws(() => save.run(4, null, 'e'));
    save.run(4, 8, 'e');
    assert.equal(read.get('e').gap_end, 8);
    save.run(null, null, 'e');
    assert.equal(read.get('e').gap_end, null);
  } finally {
    db.close();
  }
});
test('неполное создание слова откатывается', () => {
  const db = migratedThrough(migrations.length);
  db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Колода', 'ko', 'ru', 't', 't', null);
  db.exec('BEGIN');
  db.prepare('INSERT INTO vocabulary_items (id, deck_id, text, translation, reading, meaning_note, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('w', 'd', '사과', 'яблоко', null, null, 't', 't', null);
  db.prepare('INSERT INTO learning_cards VALUES (?, ?, ?, ?, ?, ?, ?)').run('c', 'w', 'cue_to_speech', 'image_or_translation', 1, 't', null);
  assert.throws(() => db.prepare('INSERT INTO review_states VALUES (?, ?, ?, ?)').run('c', null, '{}', 't'));
  db.exec('ROLLBACK');
  assert.equal(db.prepare('SELECT count(*) AS count FROM vocabulary_items').get().count, 0);
  assert.equal(db.prepare('SELECT count(*) AS count FROM learning_cards').get().count, 0);
  db.close();
});
test('Again планируется раньше Good для новой карточки', () => {
  const now = new Date('2026-01-01T00:00:00Z');
  const scheduler = fsrs(generatorParameters({ enable_fuzz: false, enable_short_term: true, learning_steps: ['1m', '10m'], relearning_steps: ['10m'] }));
  const card = createEmptyCard(now);
  assert.ok(scheduler.next(card, now, Rating.Again).card.due < scheduler.next(card, now, Rating.Good).card.due);
});
test('practice includes future and unscheduled cards from the selected deck', async () => {
  const { dueCardsSql, practiceCardsSql } = await import('../src/review/review-queries.ts');
  const db = migratedThrough(migrations.length);
  try {
    const now = '2026-01-01T00:00:00.000Z';
    const future = '2026-02-01T00:00:00.000Z';
    const insertDeck = db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?, ?, ?, ?)');
    insertDeck.run('d', 'Japanese', 'ja', 'ru', now, now, null);
    insertDeck.run('other', 'Other deck', 'ja', 'ru', now, now, null);
    const insertWord = db.prepare(`INSERT INTO vocabulary_items
      (id, deck_id, text, translation, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const insertCard = db.prepare('INSERT INTO learning_cards VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insertState = db.prepare('INSERT INTO review_states VALUES (?, ?, ?, ?)');

    for (const id of ['unscheduled', 'future', 'due', 'disabled', 'deleted-card', 'deleted-word', 'other-deck']) {
      insertWord.run(id, id === 'other-deck' ? 'other' : 'd', id, id, now, now, id === 'deleted-word' ? now : null);
      insertCard.run(id, id, 'cue_to_speech', 'image_or_translation', id === 'disabled' ? 0 : 1, now, id === 'deleted-card' ? now : null);
      if (id !== 'unscheduled') insertState.run(id, 'v', '{}', id === 'future' ? future : now);
    }

    assert.deepEqual(db.prepare(practiceCardsSql).all('d').map((card) => card.cardId), ['due', 'future', 'unscheduled']);
    assert.deepEqual(db.prepare(dueCardsSql).all('d', now).map((card) => card.cardId), ['due']);
  } finally {
    db.close();
  }
});
test('сопоставление ответов учитывает чтение и не угадывает похожие слова', async () => {
  const { matchesAnswer } = await import('../src/review/evaluate-answer.ts');
  assert.equal(matchesAnswer('  たべる。 ', '食べる', 'たべる'), true);
  assert.equal(matchesAnswer('たべない', '食べる', 'たべる'), false);
  assert.equal(matchesAnswer('...', '食べる', 'たべる'), false);
});
test('двойная отправка одного состояния не должна перезаписать повторение', () => {
  const db = migratedThrough(migrations.length);
  db.prepare('INSERT INTO decks VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Колода', 'ko', 'ru', 't', 't', null);
  db.prepare('INSERT INTO vocabulary_items (id, deck_id, text, translation, reading, meaning_note, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('w', 'd', '사과', 'яблоко', null, null, 't', 't', null);
  db.prepare('INSERT INTO learning_cards VALUES (?, ?, ?, ?, ?, ?, ?)').run('c', 'w', 'cue_to_speech', 'image_or_translation', 1, 't', null);
  db.prepare('INSERT INTO review_states VALUES (?, ?, ?, ?)').run('c', 'v', 'before', 't');
  const update = db.prepare('UPDATE review_states SET state_json = ? WHERE card_id = ? AND state_json = ?');
  assert.equal(update.run('after', 'c', 'before').changes, 1);
  assert.equal(update.run('second', 'c', 'before').changes, 0);
  db.close();
});
