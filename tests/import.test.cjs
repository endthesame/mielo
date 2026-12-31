const { ImportIndex, pairKey } = require('../src/vocabulary/import/import-row.ts');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const { parseImport, selectedImportRows, MAX_IMPORT_BYTES } = require('../src/vocabulary/import/parse-import.ts');
const { insertImportBatch } = require('../src/database/import-batch.ts');

function makeDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  const source = readFileSync('src/database/database.ts', 'utf8');
  for (const match of source.matchAll(/await transaction\.execAsync\(`([\s\S]*?)`\);/g)) db.exec(match[1]);
  db.prepare('INSERT INTO decks (id, name, target_language, translation_language, created_at, updated_at, deleted_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run('d', 'Колода', 'ko', 'ru', 't', 't', null);
  return db;
}
function adapter(db, failOnCard = false) {
  let cardCount = 0;
  return {
    getFirstAsync: async (sql, ...params) => db.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql, ...params) => db.prepare(sql).all(...params),
    prepareAsync: async (sql) => {
      const statement = db.prepare(sql);
      return { executeAsync: async (...params) => {
        if (sql.includes('INSERT INTO learning_cards') && ++cardCount === failOnCard) throw new Error('ошибка записи карточки');
        return statement.run(...params);
      }, finalizeAsync: async () => {} };
    },
  };
}
test('generated rows carry their examples through edits, duplicate skipping and atomic rollback', async () => {
  const { prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const { editDraftWord } = require('../src/vocabulary/import/photo/draft-translation.ts');
  const row = { id: 1, selected: true, text: 'hola', translation: 'привет',
    example: { text: '¡Hola, Juan!', translation: 'Привет, Хуан!' } };
  const edited = editDraftWord(row, { translation: 'здравствуй' });
  assert.equal(prepareDraft([edited], new ImportIndex(), 'es').ready[0].example, undefined);
  assert.equal(prepareDraft([row], new ImportIndex(), 'ko').ready.length, 0);
  const rows = prepareDraft([row, { ...row, id: 2, text: 'adiós', example: undefined }], new ImportIndex(), 'es').ready;
  const db = makeDb();
  const nextId = ids();
  db.exec("UPDATE decks SET target_language='es'");
  try {
    await assert.rejects(insertImportBatch(adapter(db), 'd', rows, nextId, now, { source: 'ko', target: 'ru' }));
    db.exec('BEGIN');
    await assert.rejects(insertImportBatch(adapter(db, 2), 'd', rows, nextId, now));
    db.exec('ROLLBACK');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM examples').get().n, 0);
    const result = await insertImportBatch(adapter(db), 'd', [...rows.reverse(), rows[1]], nextId, now, {source:'es',target:'ru'});
    assert.deepEqual(result, {added:2, skipped:1});
    const saved = db.prepare("SELECT v.text, e.source_type FROM examples e JOIN vocabulary_items v ON e.vocabulary_id=v.id").all();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].text, 'hola');
    assert.equal(saved[0].source_type, 'ai');
  } finally { db.close(); }
});

function ids() { let n = 0; return () => `id-${++n}`; }
const now = new Date('2026-01-01T00:00:00.000Z');

test('CSV с BOM, кавычками, разделителем и переносами в полях', () => {
  const data = '\uFEFF"사과";"яблоко; фрукт";;"строка 1\nстрока 2"\r\n猫;кошка;ねこ;"он сказал ""да"""';
  const preview = parseImport(data, ';', []);
  assert.equal(preview.errors.length, 0);
  assert.equal(preview.rows[0].translation, 'яблоко; фрукт');
  assert.equal(preview.rows[0].meaningNote, 'строка 1\nстрока 2');
  assert.equal(preview.rows[1].line, 3);
  assert.equal(preview.rows[1].meaningNote, 'он сказал "да"');
});

test('разделители, ошибки, пустые строки и дубликаты с нормализацией', () => {
  const result = parseImport('ＣＡＴ,кот\ncat,КОТ\n\nDOG,собака\nбез перевода,\nслишком,много,полей,ещё,одно', ',', [{ text: 'dog', translation: 'Собака' }]);
  assert.equal(result.totalRows, 5);
  assert.equal(result.rows.length, 1);
  assert.equal(result.duplicateCount, 2);
  assert.deepEqual(result.duplicates.map((item) => item.line), [2, 4]);
  assert.deepEqual(result.errors.map((error) => error.line), [5, 6]);
  assert.equal(parseImport('猫\tкошка\tねこ', '\t', []).rows[0].reading, 'ねこ');
  assert.equal(parseImport('a;b\n"bad;text', ';', []).errors[0].line, 2);
});

test('ограничения по размеру и числу записей', () => {
  assert.equal(parseImport(Array(5000).fill('a;b').join('\n'), ';', []).totalRows, 5000);
  assert.throws(() => parseImport(Array(5001).fill('a;b').join('\n'), ';', []), /5,000/);
  assert.throws(() => parseImport('x'.repeat(MAX_IMPORT_BYTES + 1), ';', []), /5 MiB/);
  assert.throws(() => parseImport('\n\n', ';', []), /No data/);
  assert.throws(() => parseImport('a\0;b\0', ';', []), /UTF-8/);
});

test('импорт создаёт карточки и состояния и повторно проверяет дубликаты', async () => {
  const db = makeDb();
  const rows = parseImport('사과;яблоко\n猫;кошка;ねこ', ';', []).rows;
  const tx = adapter(db); const generate = ids();
  db.exec('BEGIN');
  assert.deepEqual(await insertImportBatch(tx, 'd', rows, generate, now), { added: 2, skipped: 0 });
  db.exec('COMMIT');
  db.exec('BEGIN');
  assert.deepEqual(await insertImportBatch(tx, 'd', rows, generate, now), { added: 0, skipped: 2 });
  db.exec('COMMIT');
  assert.equal(db.prepare('SELECT count(*) AS n FROM vocabulary_items').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 2);
  assert.equal(db.prepare('SELECT count(*) AS n FROM review_states').get().n, 2);
  assert.equal(db.prepare('SELECT due_at FROM review_states LIMIT 1').get().due_at, now.toISOString());
  db.close();
});

test('ошибка при создании карточки откатывает весь пакет', async () => {
  const db = makeDb();
  db.exec('BEGIN');
  await assert.rejects(insertImportBatch(adapter(db, 2), 'd', parseImport('사과;яблоко\n猫;кошка', ';', []).rows, ids(), now));
  db.exec('ROLLBACK');
  assert.equal(db.prepare('SELECT count(*) AS n FROM vocabulary_items').get().n, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 0);
  db.close();
});

test('предельный пакет создаёт 5000 слов с карточками и состояниями', async () => {
  const db = makeDb();
  const rows = parseImport(Array.from({ length: 5000 }, (_, i) => `word${i};перевод${i}`).join('\n'), ';', []).rows;
  db.exec('BEGIN');
  const result = await insertImportBatch(adapter(db), 'd', rows, ids(), now);
  db.exec('COMMIT');
  assert.deepEqual(result, { added: 5000, skipped: 0 });
  assert.equal(db.prepare('SELECT count(*) AS n FROM vocabulary_items').get().n, 5000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 5000);
  assert.equal(db.prepare('SELECT count(*) AS n FROM review_states').get().n, 5000);
  db.close();
});

test('photo import preserves drafts across pages, partial saves and transaction retries', async () => {
  const { appendWords, prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const { checkCandidates } = require('../src/vocabulary/import/photo/candidates.ts');
  const first = appendWords([], ['학교', '아침을 먹다', '사과'], 0);
  first[0].translation = ' школа ';
  first[1].translation = '   ';
  first[2].translation = 'яблоко';
  first[2].selected = false;
  const keys = new Set(first.map(row => pairKey({ ...row, translation: '' })));
  const next = checkCandidates([
    { text: '학교', selected: true },
    { text: '도서관', selected: true },
    { text: '책', selected: false },
  ], new Set(), keys);
  assert.equal(next[0].issue, 'draft');
  const draft = appendWords(first, next.filter(row => row.checked).map(row => row.text), first.length);
  assert.equal(draft.length, 4);
  assert.equal(draft[3].translation, '');
  draft[3].translation = 'библиотека';
  const batch = prepareDraft(draft, new ImportIndex());
  assert.deepEqual(batch.ready.map(row => [row.line, row.text, row.translation]), [
    [1, '학교', 'школа'], [4, '도서관', 'библиотека'],
  ]);
  assert.deepEqual(batch.remaining, first.slice(1));
  assert.equal(prepareDraft(batch.remaining, new ImportIndex()).ready.length, 0);

  const db = makeDb();
  const generate = ids();
  try {
    db.exec('BEGIN');
    await assert.rejects(insertImportBatch(adapter(db, 2), 'd', batch.ready, generate, now));
    db.exec('ROLLBACK');
    assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 0);
    assert.deepEqual(prepareDraft(draft, new ImportIndex()), batch);
    db.exec('BEGIN');
    assert.deepEqual(await insertImportBatch(adapter(db), 'd', batch.ready, generate, now), { added: 2, skipped: 0 });
    db.exec('COMMIT');
    assert.equal(db.prepare('SELECT count(*) AS n FROM review_states').get().n, 2);
    assert.equal(prepareDraft(draft, new ImportIndex(batch.ready)).ready.length, 0);
    const continued = appendWords(batch.remaining, ['가방'], draft.length);
    assert.equal(new Set(continued.map(row => row.id)).size, 3);
    continued[0].translation = 'завтракать';
    assert.equal(prepareDraft(continued, new ImportIndex()).ready[0].text, '아침을 먹다');
  } finally {
    db.close();
  }
});

test('card drafts survive partial import and rollback, and follow deck deletion', async () => {
  const { readDraft, writeDraft, draftCount } = require('../src/database/vocabulary-drafts.ts');
  const { prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const db = makeDb();
  const tx = { ...adapter(db), runAsync: async (sql, ...args) => db.prepare(sql).run(...args) };
  const pair = { source: 'ko', target: 'ru' };
  const rows = Array.from({ length: 12 }, (_, id) => ({
    id, text: '단어' + id, translation: 'слово' + id, selected: id < 7,
    example: { text: '문장', translation: 'пример' }, needsReview: id === 10,
  }));
  const draft = { source: 'generated', rows, pair };
  try {
    await writeDraft(tx, 'd', { ...draft, source: 'photo', rows: rows.slice(0, 3) });
    await writeDraft(tx, 'd', draft);
    assert.equal(await draftCount(tx, 'd'), 12);
    assert.equal(await draftCount(tx, 'other'), 0);
    const { ready, remaining } = prepareDraft(rows, new ImportIndex(), 'ko');
    assert.equal(ready.length, 7);
    db.exec('BEGIN');
    await insertImportBatch(tx, 'd', ready, ids(), now, pair);
    await writeDraft(tx, 'd', { ...draft, rows: remaining });
    db.exec('ROLLBACK');
    assert.deepEqual(await readDraft(tx, 'd'), draft);
    assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 0);
    db.exec('BEGIN');
    await insertImportBatch(tx, 'd', ready, ids(), now, pair);
    await writeDraft(tx, 'd', { ...draft, rows: remaining });
    db.exec('COMMIT');
    assert.equal(await draftCount(tx, 'd'), 5);
    assert.deepEqual((await readDraft(tx, 'd')).rows, rows.slice(7));
    assert.equal(db.prepare('SELECT count(*) AS n FROM learning_cards').get().n, 7);
    db.exec("UPDATE decks SET deleted_at='now' WHERE id='d'");
    assert.equal(await readDraft(tx, 'd'), null);
    await assert.rejects(writeDraft(tx, 'd', draft));
  } finally { db.close(); }
});

test('different meanings require consent, keep metadata and receive independent FSRS states', async () => {
  const csv = '눈;глаз\n눈;снег;нун;погода\n눈; СНЕГ ';
  const preview = parseImport(csv, ';', []);
  assert.equal(preview.rows.length, 1);
  assert.equal(preview.duplicateCount, 1);
  assert.equal(preview.conflicts.length, 1);
  const [{ row, previous }] = preview.conflicts;
  assert.equal(previous, 'глаз');
  const db = makeDb();
  const tx = adapter(db), next = ids();
  try {
    assert.deepEqual(await insertImportBatch(tx, 'd', [...preview.rows, row], next, now), { added: 1, skipped: 1 });
    const read = () => db.prepare('SELECT text, translation FROM vocabulary_items').all();
    assert.equal(parseImport(csv, ';', read()).conflicts[0].row.line, 2);
    assert.deepEqual(selectedImportRows(preview, new Set()), preview.rows);
    const [, approved] = selectedImportRows(preview, new Set([2]));
    assert.equal(approved.separate, true);
    assert.deepEqual(await insertImportBatch(tx, 'd', [approved, approved], next, now), { added: 1, skipped: 1 });
    assert.equal(parseImport(csv, ';', read()).duplicateCount, 3);
    assert.equal(db.prepare("SELECT meaning_note FROM vocabulary_items WHERE translation='снег'").get().meaning_note, 'погода');
    assert.equal(db.prepare('SELECT count(DISTINCT card_id) AS n FROM review_states').get().n, 2);
  } finally { db.close(); }
});

test('photo and generated drafts retain conflicts, invalidate consent on edits and skip only exact pairs', () => {
  const { prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const { editDraftWord } = require('../src/vocabulary/import/photo/draft-translation.ts');
  const deck = new ImportIndex([{ text: 'FLY', translation: 'муха' }]);
  const word = { id: 1, selected: true, text: 'fly', translation: 'летать' };
  const draft = [word, { ...word, id: 2, translation: 'МУХА' }, { ...word, id: 3, text: 'swim' }];
  const batch = prepareDraft(draft, deck, 'en');
  assert.equal(batch.rows[0].previous, 'муха');
  assert.deepEqual(batch.remaining, [word]);
  assert.equal(batch.ready.length, 1);
  const approved = { ...word, separate: true };
  assert.equal(prepareDraft([approved], deck, 'en').ready[0].separate, true);
  assert.equal(prepareDraft([editDraftWord(approved, { translation: 'лететь' })], deck, 'en').ready.length, 0);
});

test('AI focus survives draft recovery and import, and renaming invalidates the previous blank', async () => {
  const { parseVocabulary } = require('../src/ai/generate.ts');
  const { decodeDraft } = require('../src/vocabulary/drafts/draft.ts');
  const { prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const item = { text: '가다', translation: 'идти',
    example: { sentence: '어제 학교에 갔어요.', translation: 'Вчера я ходил в школу.', focus: '갔어요' } };
  const { rows } = parseVocabulary({ status: 'ok', items: [item] }, 1, true, new Set(), 'ko');
  const draft = decodeDraft(JSON.stringify({ source: 'generated', pair: { source: 'ko', target: 'ru' },
    rows: [{ id: 1, selected: true, ...rows[0] }] }));
  const db = makeDb();
  try {
    await insertImportBatch(adapter(db), 'd', prepareDraft(draft.rows, new ImportIndex()).ready, ids(), now);
    const read = () => ({ ...db.prepare('SELECT gap_start, gap_end, gap_mode FROM examples').get() });
    assert.deepEqual(read(), { gap_start: 7, gap_end: 10, gap_mode: 'suggested' });
    db.exec("UPDATE vocabulary_items SET translation='ходить'");
    assert.equal(read().gap_start, 7);
    db.exec("UPDATE vocabulary_items SET text='자다'");
    assert.deepEqual(read(), { gap_start: null, gap_end: null, gap_mode: 'auto' });
    db.exec("UPDATE examples SET gap_mode='reading'; UPDATE vocabulary_items SET text='오다'");
    assert.equal(read().gap_mode, 'reading');
  } finally { db.close(); }
});

test('photo save counts filtered duplicates and preserves an opted-in source sentence as a manual example', async () => {
  const { prepareDraft } = require('../src/vocabulary/import/photo/draft.ts');
  const row = { id: 1, text: '커피를', translation: 'кофе', selected: true,
    example: { text: '저는 커피를 마셔요.', translation: '', gap: { start: 3, end: 6 }, ai: false } };
  const { editDraftWord } = require('../src/vocabulary/import/photo/draft-translation.ts');
  assert.equal(editDraftWord(row, { translation: 'кофе' }).needsReview, undefined);
  assert.equal(editDraftWord(row, { text: '커피' }).needsReview, true);
  const draft = [row, { ...row, id: 2 }, { id: 3, text: '집', translation: '', selected: true }];
  const batch = prepareDraft(draft, new ImportIndex());
  assert.equal(batch.skipped, 1);
  assert.deepEqual(batch.remaining, [draft[2]]);
  const db = makeDb();
  try {
    await insertImportBatch(adapter(db), 'd', batch.ready, ids(), now);
    assert.deepEqual({ ...db.prepare('SELECT source_type, gap_start, gap_end FROM examples').get() },
      {source_type:'manual', gap_start:3, gap_end:6});
  } finally { db.close(); }
});
