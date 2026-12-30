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
  db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Японский', 'ja', 'ru', 't', 't', null);
  for (const migration of migrations.slice(2)) db.exec(migration);
  assert.equal(db.prepare('SELECT name FROM decks WHERE id = ?').get('d').name, 'Японский');
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, migrations.length);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name = 'review_logs'").get());
  db.close();
});
test('cloze migration preserves existing examples and allows saving and clearing manual ranges', () => {
  const db = migratedThrough(7);
  try {
    db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'English', 'en', 'ru', 't', 't', null);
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
  db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Колода', 'ko', 'ru', 't', 't', null);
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
  const { roundCardsSql, practiceCardsSql, speechVocabularySql } = await import('../src/review/review-queries.ts');
  const db = migratedThrough(migrations.length);
  try {
    const now = '2026-01-01T00:00:00.000Z';
    const future = '2026-02-01T00:00:00.000Z';
    const insertDeck = db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
    insertDeck.run('d', 'Japanese', 'ja', 'ru', now, now, null);
    insertDeck.run('other', 'Other deck', 'ko', 'ru', now, now, null);
    const insertWord = db.prepare(`INSERT INTO vocabulary_items
      (id, deck_id, text, translation, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)`);
    const insertCard = db.prepare('INSERT INTO learning_cards VALUES (?, ?, ?, ?, ?, ?, ?)');
    const insertState = db.prepare('INSERT INTO review_states VALUES (?, ?, ?, ?)');

    for (const id of ['unscheduled', 'future', 'due', 'disabled', 'deleted-card', 'deleted-word', 'other-deck']) {
      insertWord.run(id, id === 'other-deck' ? 'other' : 'd', id, id, now, now, id === 'deleted-word' ? now : null);
      insertCard.run(id, id, 'cue_to_speech', 'image_or_translation', id === 'disabled' ? 0 : 1, now, id === 'deleted-card' ? now : null);
      if (id !== 'unscheduled') insertState.run(id, 'v', '{"state":1}', id === 'future' ? future : now);
    }

    db.exec(`INSERT INTO examples (id, vocabulary_id, text) VALUES ('e1', 'due', 'One'), ('e2', 'due', 'Two')`);
    const practice = db.prepare(practiceCardsSql).all(JSON.stringify(['d']));
    const spaced = db.prepare(roundCardsSql).all(JSON.stringify(['d']), now, 20, 0);
    assert.deepEqual(practice.map(card => card.cardId), ['due', 'future', 'unscheduled']);
    assert.deepEqual(practice.map(card => card.vocabularyId), ['due', 'future', 'unscheduled']);
    assert.equal(spaced[0].vocabularyId, 'due');
    assert.deepEqual(practice.map(card => card.exampleWordId), ['due', null, null]);
    assert.deepEqual(spaced.map(card => card.cardId), ['due']);
    assert.equal(spaced[0].exampleWordId, 'due');
    const { deckCountsSql, singleDeckCountsSql, dueCountSql, wordCountSql } = await import('../src/database/deck-queries.ts');
    insertDeck.run('empty', 'Empty', 'ko', 'ru', now, now, null);
    insertDeck.run('removed', 'Removed', 'ko', 'ru', now, now, now);
    db.exec(`UPDATE review_states SET state_json = '{"state":2}' WHERE card_id <> 'other-deck'`);
    const rows = db.prepare(deckCountsSql).all(now);
    assert.deepEqual(Object.fromEntries(rows.map(row => [row.id, row.progress])), { d: 2 / 3, other: 0, empty: null });
    const readProgress = () => db.prepare(singleDeckCountsSql).get(now, 'd').progress;
    assert.equal(readProgress(), 2 / 3);
    db.exec(`UPDATE review_states SET state_json = '{"state":3}' WHERE card_id = 'due'`);
    assert.equal(readProgress(), 1 / 3);
    assert.deepEqual(Object.fromEntries(rows.map(({ id, words, due }) => [id, [words, due]])),
      { d: [5, 1], other: [1, 1], empty: [0, 0] });
    for (const { id, words, due } of rows) {
      assert.equal(db.prepare(wordCountSql).get(id).count, words);
      assert.equal(db.prepare(dueCountSql).get(now, id).count, due);
      assert.equal(db.prepare(roundCardsSql).all(JSON.stringify([id]), now, 20, 0).length, due);
    }
    const hints = db.prepare(speechVocabularySql);
    assert.deepEqual(hints.all(JSON.stringify(['d', 'other']), 'ja').map(({ text }) => text).sort(),
      ['due', 'future', 'unscheduled']);
    assert.deepEqual(hints.all(JSON.stringify(['d']), 'ko'), []);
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
  db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Колода', 'ko', 'ru', 't', 't', null);
  db.prepare('INSERT INTO vocabulary_items (id, deck_id, text, translation, reading, meaning_note, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run('w', 'd', '사과', 'яблоко', null, null, 't', 't', null);
  db.prepare('INSERT INTO learning_cards VALUES (?, ?, ?, ?, ?, ?, ?)').run('c', 'w', 'cue_to_speech', 'image_or_translation', 1, 't', null);
  db.prepare('INSERT INTO review_states VALUES (?, ?, ?, ?)').run('c', 'v', 'before', 't');
  const update = db.prepare('UPDATE review_states SET state_json = ? WHERE card_id = ? AND state_json = ?');
  assert.equal(update.run('after', 'c', 'before').changes, 1);
  assert.equal(update.run('second', 'c', 'before').changes, 0);
  db.close();
});
test('folder migration preserves legacy decks and deleting a folder keeps their words and review state', async () => {
  const { detachAndDeleteFolder } = await import('../src/database/folder-queries.ts');
  const db = migratedThrough(9);
  const now = '2026-01-01T00:00:00.000Z';
  try {
    db.prepare(`INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at)
      VALUES (?, ?, 'ko', 'en', ?, ?)`).run('d', 'Legacy deck', now, now);
    db.prepare(`INSERT INTO vocabulary_items (id, deck_id, text, translation, created_at, updated_at)
      VALUES ('w', 'd', '사과', 'apple', ?, ?)`).run(now, now);
    db.prepare("INSERT INTO learning_cards VALUES ('c', 'w', 'cue_to_speech', 'image_or_translation', 1, ?, NULL)").run(now);
    db.prepare("INSERT INTO review_states VALUES ('c', 'v', 'before', ?)").run(now);
    for (const migration of migrations.slice(9)) db.exec(migration);

    assert.equal(db.prepare("SELECT folder_id FROM decks WHERE id = 'd'").get().folder_id, null);
    db.prepare("INSERT INTO folders VALUES ('f', 'Korean', ?, ?, NULL)").run(now, now);
    db.exec("UPDATE decks SET folder_id = 'f' WHERE id = 'd'");
    const { deckCountsSql } = await import('../src/database/deck-queries.ts');
    const stats = () => db.prepare(deckCountsSql).all(now).map((row) => ({ ...row }));
    assert.deepEqual(stats(), [{ id: 'd', words: 1, due: 0, progress: 0, fresh: 0, unseen: 0, invalid: 1, nextAt: null }]);

    const transaction = { runAsync: async (sql, ...params) => db.prepare(sql).run(...params) };
    db.exec('BEGIN');
    assert.equal(await detachAndDeleteFolder(transaction, 'f', now), true);
    db.exec('COMMIT');
    assert.deepEqual(stats(), [{ id: 'd', words: 1, due: 0, progress: 0, fresh: 0, unseen: 0, invalid: 1, nextAt: null }]);
    assert.equal(db.prepare("SELECT deleted_at FROM folders WHERE id = 'f'").get().deleted_at, now);
    assert.deepEqual({ ...db.prepare("SELECT folder_id, deleted_at FROM decks WHERE id = 'd'").get() },
      { folder_id: null, deleted_at: null });
    assert.equal(db.prepare("SELECT text FROM vocabulary_items WHERE id = 'w'").get().text, '사과');
    assert.equal(db.prepare("SELECT state_json FROM review_states WHERE card_id = 'c'").get().state_json, 'before');
  } finally {
    db.close();
  }
});

test('combined review keeps independently scheduled copies and filters disabled or deleted records', async () => {
  const { roundCardsSql, practiceCardsSql } = await import('../src/review/review-queries.ts');
  const db = migratedThrough(migrations.length);
  const now = '2026-01-02T00:00:00.000Z';
  const earlier = '2026-01-01T00:00:00.000Z';
  const future = '2026-02-01T00:00:00.000Z';
  try {
    for (const [id, language, due] of [['one', 'ko', now], ['two', 'ja', earlier], ['future', 'ko', future], ['deleted', 'ko', now], ['outside', 'ko', now]]) {
      db.prepare(`INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, 'en', ?, ?, ?)`).run(id, id, language, now, now, id === 'deleted' ? now : null);
      db.prepare(`INSERT INTO vocabulary_items (id, deck_id, text, translation, created_at, updated_at)
        VALUES (?, ?, 'same', 'same', ?, ?)`).run(id, id, now, now);
      db.prepare("INSERT INTO learning_cards VALUES (?, ?, 'cue_to_speech', 'image_or_translation', 1, ?, NULL)").run(id, id, now);
      db.prepare("INSERT INTO review_states VALUES (?, 'v', '{\"state\":2}', ?)").run(id, due);
    }
    const ids = JSON.stringify(['one', 'two', 'future', 'deleted', 'one']);
    const due = db.prepare(roundCardsSql).all(ids, now, 20, 0);
    assert.deepEqual(due.map(({ cardId, deckName, targetLanguage }) => [cardId, deckName, targetLanguage]),
      [['two', 'two', 'ja'], ['one', 'one', 'ko']]);
    const { scopeCountsSql } = await import('../src/database/deck-queries.ts');
    assert.equal(db.prepare(scopeCountsSql).all(now, ids).reduce((sum, row) => sum + row.due, 0), due.length);
    assert.equal(db.prepare(practiceCardsSql).all(ids).length, 3);
    assert.deepEqual(db.prepare(practiceCardsSql).all('[]'), []);
  } finally {
    db.close();
  }
});

test('review interval previews use the scheduler and localize minutes, hours, and days', async () => {
  const { scheduleReview } = await import('../src/review/scheduler.ts');
  const { formatReviewInterval } = await import('../src/review/review-interval.ts');
  const now = new Date('2026-01-01T00:00:00Z');
  const state = JSON.parse(JSON.stringify(createEmptyCard(now)));
  const again = scheduleReview(state, Rating.Again, now).card.due;
  const hard = scheduleReview(state, Rating.Hard, now).card.due;
  assert.equal(formatReviewInterval(again, now, 'en'), '1 min');
  assert.equal(formatReviewInterval(hard, now, 'ru'), '6 мин');
  assert.equal(formatReviewInterval(new Date('2026-01-01T02:00:00Z'), now, 'en'), '2 h');
  assert.equal(formatReviewInterval(new Date('2026-01-04T00:00:00Z'), now, 'en'), '3 d');
});

test('study snapshot limits large imports and prioritizes learning, relearning, then reviews', () => {
  const { roundCardsSql } = require('../src/review/review-queries.ts');
  const { scopeCountsSql } = require('../src/database/deck-queries.ts');
  const { startedTodaySql } = require('../src/review/queue-sql.ts');
  const { planRound, combineCounts } = require('../src/review/study-load.ts');
  const db = migratedThrough(migrations.length);
  const now = '2026-02-01T10:00:00.000Z';
  const next = '2026-02-01T10:01:00.000Z';
  const ids = '["a","b","a"]';
  try {
    db.exec(`INSERT INTO decks(id,name,target_language,translation_language,created_at,updated_at)
      VALUES ('a','A','ko','en','t','t'), ('b','B','ko','en','t','t');
      WITH RECURSIVE seq(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM seq WHERE i<5000)
      INSERT INTO vocabulary_items(id,deck_id,text,translation,created_at,updated_at)
      SELECT i, CASE WHEN i%2 THEN 'a' ELSE 'b' END, i,i,'t','t' FROM seq;
      INSERT INTO learning_cards SELECT id,id,'cue_to_speech','image_or_translation',1,'t',NULL FROM vocabulary_items;
      INSERT INTO review_states SELECT id,'v','{"state":0}','2026-01-01T00:00:00.000Z' FROM learning_cards;`);
    const counts = (time = now) => combineCounts(db.prepare(scopeCountsSql).all(time, ids));
    const load = (plan) => db.prepare(roundCardsSql).all(ids, now, plan.reviews, plan.fresh);
    const budget = { limit: 10, used: 0 };
    assert.deepEqual(counts(), { due: 0, fresh: 5000, unseen: 5000, invalid: 0, nextAt: null });
    assert.equal(load(planRound(counts(), budget)).length, 10);
    const update = db.prepare('UPDATE review_states SET state_json = ?, due_at = ? WHERE card_id = ?');
    update.run('{"state":2}', '2026-01-25', '1');
    update.run('{"state":3}', now, '2');
    update.run('{"state":1}', '2026-02-01T09:00:00.000Z', '3');
    update.run('{"state":1}', next, '4');
    assert.equal(counts().nextAt, next);
    assert.equal(counts().due, 3);
    assert.equal(counts(next).due, 4);
    for (const start of ['normal', 'reviews', 'extra', 'all']) {
      const plan = planRound(counts(), budget, start);
      const cards = load(plan);
      assert.equal(cards.length, plan.size);
      if (start !== 'extra') assert.deepEqual(cards.slice(0, 3).map(c => c.cardId), ['3','2','1']);
    }
    const log = db.prepare("INSERT INTO review_logs VALUES (?, ?, 1, ?, 'v', '{}', ?, '{}', '{}')");
    const used = () => db.prepare(startedTodaySql).get('2026-02-01', '2026-02-02').used;
    log.run('1', '1', '2026-01-31', '{"state":0}');
    log.run('2', '1', now, '{"state":2}');
    log.run('3', '2', '2026-02-01', '{"state":0}');
    log.run('4', '2', now, '{"state":0}');
    log.run('5', '3', '2026-02-02', '{"state":0}');
    assert.equal(used(), 1);
    db.exec('BEGIN');
    log.run('6', '3', now, '{"state":0}');
    assert.equal(used(), 2);
    db.exec('ROLLBACK');
    assert.equal(used(), 1);
    assert.equal(load(planRound(counts(), { limit: 10, used: used() })).length, 12);
    assert.match(db.prepare('EXPLAIN QUERY PLAN ' + startedTodaySql).all('a','b').map(row => row.detail).join(' '), /review_logs_time_idx/);
  } finally { db.close(); }
});

const { migrateLegacySpeech } = require('../src/database/legacy-speech.ts');

test('legacy speech cleanup retries partial deletion and preserves a new engine selection', async () => {
  const db = migratedThrough(migrations.length);
  const storage = {
    getFirstAsync: (sql, ...args) => db.prepare(sql).get(...args),
    runAsync: (sql, ...args) => db.prepare(sql).run(...args),
  };
  const files = new Set(['document/ggml-tiny.bin', 'cache/ggml-tiny-download.bin', 'document/other.bin']);
  const remove = (location, name) => files.delete(location + '/' + name);
  try {
    db.exec("INSERT INTO settings VALUES ('speech_engine', 'whisper'), ('voice_enabled', 'false')");
    await assert.rejects(migrateLegacySpeech(storage, (location, name) => {
      if (location === 'cache') throw new Error('busy');
      remove(location, name);
    }), /busy/);
    assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'speech_engine'").get(), undefined);
    assert.equal(files.size, 2);
    db.exec("INSERT INTO settings VALUES ('speech_engine', 'tinyasr')");
    await migrateLegacySpeech(storage, remove);
    assert.deepEqual([...files], ['document/other.bin']);
    assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'speech_engine'").get().value, 'tinyasr');
    assert.equal(db.prepare("SELECT value FROM settings WHERE key = 'voice_enabled'").get().value, 'false');
    await migrateLegacySpeech(storage, assert.fail);
  } finally { db.close(); }
});

test('card materials commit together, preserving corpus annotations and rolling back failed replacements', async () => {
  const { writeMaterials, readImage } = require('../src/database/card-materials.ts');
  const db = migratedThrough(migrations.length);
  const tx = {
    runAsync: async (sql, ...args) => db.prepare(sql).run(...args),
    getFirstAsync: async (sql, ...args) => db.prepare(sql).get(...args) ?? null,
  };
  try {
    db.exec(`INSERT INTO decks(id,name,target_language,translation_language,created_at,updated_at)
      VALUES ('d','deck','ko','ru','now','now');
      INSERT INTO vocabulary_items(id,deck_id,text,translation,created_at,updated_at)
      VALUES ('w','d','집','дом','now','now');
      INSERT INTO examples(id,vocabulary_id,text,source_type,gap_start,gap_end,gap_grammar,highlight_start,highlight_end)
      VALUES ('e','w','우리 집','korean-corpus',3,4,'NNG',3,4);`);
    const image = { name: 'a.jpg', mimeType: 'image/jpeg' };
    const manual = { id: 'm', text: '집에 가요.', translation: null, gap: null };
    await writeMaterials(tx, 'w', { image, examples: [manual,
      { id: 'e', text: '우리 집', translation: 'Наш дом', gap: { start: 3, end: 4 } }] });
    const row = () => db.prepare("SELECT * FROM examples WHERE id='e'").get();
    assert.equal(row().gap_grammar, 'NNG');
    assert.equal(row().highlight_start, 3);
    assert.equal(row().source_type, 'korean-corpus');
    db.exec('BEGIN');
    assert.deepEqual(await writeMaterials(tx, 'w', { image: { name: 'b.jpg' }, removedExampleIds: ['e'] }), ['a.jpg']);
    await assert.rejects(writeMaterials(tx, 'w', { examples: [{ ...manual, text: '' }] }));
    db.exec('ROLLBACK');
    assert.deepEqual(await readImage(tx, 'w'), image);
    assert.equal(row().translation, 'Наш дом');
    assert.equal(db.prepare('SELECT count(*) n FROM dismissed_corpus_examples').get().n, 0);
    await writeMaterials(tx, 'w', { examples: [{ ...manual, id: 'e', text: '우리 집입니다.' }] });
    assert.equal(row().highlight_start, null);
    assert.equal(row().gap_grammar, null);
    assert.deepEqual(await writeMaterials(tx, 'w', { removedExampleIds: ['e'], image: null }), ['a.jpg']);
    assert.equal(await readImage(tx, 'w'), null);
    assert.equal(db.prepare('SELECT normalized_text FROM dismissed_corpus_examples').get().normalized_text, '우리 집입니다.');
    assert.equal(db.prepare('SELECT count(*) n FROM examples').get().n, 1);
  } finally { db.close(); }
});

test('startup image cleanup protects staged files referenced by manual drafts', async () => {
  const db = migratedThrough(migrations.length);
  try {
    db.exec(`INSERT INTO decks(id,name,target_language,translation_language,created_at,updated_at)
      VALUES ('d','deck','ko','ru','now','now')`);
    const draft = { source: 'manual', rows: [{ image: { name: 'draft.jpg' } }, { image: null }] };
    db.prepare("INSERT INTO vocabulary_drafts VALUES ('d',1,2,?)").run(JSON.stringify(draft));
    const { referencedImageNames } = require('../src/database/card-materials.ts');
    const tx = { getAllAsync: async sql => db.prepare(sql).all() };
    assert.deepEqual(await referencedImageNames(tx), new Set(['draft.jpg']));
    db.exec('DELETE FROM vocabulary_drafts');
    assert.deepEqual(await referencedImageNames(tx), new Set());
  } finally { db.close(); }
});

test('widget selection wraps around, limits the shared data and leaves FSRS unchanged', () => {
  const { widgetWordsSql, widgetReserveSql } = require('../src/database/widget-queries.ts');
  const db = migratedThrough(migrations.length);
  try {
    db.exec(`INSERT INTO decks(id,name,target_language,translation_language,created_at,updated_at)
      VALUES ('d','Deck','ko','ru','t','t');
      WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i < 5000)
      INSERT INTO vocabulary_items(id,deck_id,text,translation,created_at,updated_at)
      SELECT printf('%04d',i),'d','가다','идти','t','t' FROM n;
      INSERT INTO learning_cards SELECT id,id,'cue_to_speech','image_or_translation',1,'t',NULL FROM vocabulary_items;
      UPDATE learning_cards SET enabled=0 WHERE id='4998';
      UPDATE vocabulary_items SET deleted_at='t' WHERE id='4999';
      INSERT INTO examples(id,vocabulary_id,text,gap_start,gap_end)
      VALUES ('a','5000','other',null,null),('b','5000','학교에 갔어요.',4,7);`);
    const query = db.prepare(widgetWordsSql);
    const count = db.prepare('select total_changes() n').get().n;
    const batch = query.all('d','4997','4997');
    assert.equal(batch.length, 48);
    assert.equal(batch[0].more, 1);
    assert.deepEqual(batch.slice(0,3).map(x => x.id), ['4997','5000','0001']);
    assert.equal(batch[1].example, '학교에 갔어요.');
    assert.equal(new Set(batch.map(x => x.id)).size,48);
    assert.equal(db.prepare('select total_changes() n').get().n,count);
    db.exec("UPDATE vocabulary_items SET text='가', translation='очень длинный перевод' WHERE id='1234'");
    const reserve = db.prepare(widgetReserveSql);
    const hidden = reserve.all(0, 'd', 0);
    assert.equal(hidden.length, 16);
    assert.equal(hidden[0].id, '1234');
    assert.ok(hidden.every(word => word.translation === ''));
    assert.ok(!reserve.all(1, 'd', 1).some(word => word.id === '1234'));
    db.exec("UPDATE decks SET deleted_at='t'");
    assert.equal(query.all('d','','').length,0);
  } finally { db.close(); }
});
