const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createDraftSession } = require('../src/vocabulary/drafts/session.ts');
const { decodeDraft, hasContent, nextRowId } = require('../src/vocabulary/drafts/draft.ts');

const pair = { source: 'ko', target: 'ru' };
const manual = text => ({ source: 'manual', rows: [{
  id: 8, text, translation: '', reading: '', meaningNote: '', alternatives: '',
  expanded: true, machine: false, revision: 1,
}] });
const photo = { source: 'photo', rows: [{ id: 3, text: '집', translation: 'дом', selected: true }] };

test('empty forms leave an existing draft alone, typing coalesces, close flushes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writes = [];
  const session = createDraftSession(pair, null, async value => writes.push(value));
  session.change({ source: 'manual', rows: [] });
  await session.close();
  assert.equal(writes.length, 0);
  session.change(manual('ㅎ'));
  t.mock.timers.tick(700);
  session.change(manual('하'));
  t.mock.timers.tick(799);
  assert.equal(writes.length, 0);
  t.mock.timers.tick(1);
  assert.deepEqual(writes, [{ ...manual('하'), pair }]);
  session.change(manual('한'));
  await session.close();
  t.mock.timers.tick(5000);
  assert.deepEqual(writes[1], { ...manual('한'), pair });
  assert.equal(writes.length, 2);
});

test('continuous typing checkpoints after five seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const writes = [];
  const session = createDraftSession(pair, null, async value => writes.push(value));
  for (let i = 0; i < 10; i++) {
    session.change(manual(String(i)));
    t.mock.timers.tick(500);
  }
  assert.deepEqual(writes, [{ ...manual('9'), pair }]);
  await session.close();
});

test('saving waits for in-flight autosave and prevents late writes after commit', async () => {
  const blocker = Promise.withResolvers();
  const writes = [];
  const session = createDraftSession(pair, null, async value => {
    await blocker.promise;
    writes.push(value);
  });
  session.change(photo);
  session.change({ source: 'photo', rows: [{ ...photo.rows[0], translation: 'домик' }] });
  const saving = session.commit(null, async rest => writes.push(rest));
  session.checkpoint();
  blocker.resolve();
  await saving;
  await session.close();
  assert.deepEqual(writes, [{ ...photo, pair }, null]);
});

test('a failed transaction keeps edits and failed autosaves retry on close', async () => {
  let saved;
  let offline = true;
  const session = createDraftSession(pair, null, async draft => {
    if (offline) throw Error('disk full');
    saved = draft;
  });
  session.change(manual('집'));
  await assert.rejects(session.commit(null, async () => { throw Error('rollback'); }));
  await assert.rejects(session.close());
  offline = false;
  await session.close();
  assert.deepEqual(saved, { ...manual('집'), pair });
});

test('manual draft keeps optional fields and restored ids cannot collide', () => {
  const draft = { ...manual(''), pair };
  assert.equal(hasContent(draft.rows[0]), false);
  draft.rows[0].alternatives = 'ответ\nдругой ответ';
  assert.equal(hasContent(draft.rows[0]), true);
  assert.deepEqual(decodeDraft(JSON.stringify(draft)), draft);
  assert.equal(nextRowId(draft.rows), 9);
  assert.throws(() => decodeDraft(JSON.stringify({ ...draft, rows: [{ id: 1 }] })));
  const restored = decodeDraft(JSON.stringify({ ...photo, pair, rows: [{ ...photo.rows[0], translatedBy: '1' }] }));
  assert.equal(restored.rows[0].translatedBy, 'restored');
});

test('manual draft restores image, examples and blank without requiring a finished word', () => {
  const draft = { ...manual(''), pair };
  const row = draft.rows[0];
  const image = { name: 'a'.repeat(36) + '.jpg', mimeType: 'image/jpeg' };
  row.image = image;
  assert.equal(hasContent(row), true);
  row.examples = [{ id: 'one', text: 'I went home.', translation: null, gap: { start: 2, end: 6 } }];
  assert.deepEqual(decodeDraft(JSON.stringify(draft)), draft);
  delete row.image;
  assert.equal(hasContent(row), true);
  row.image = { name: '../image.jpg' };
  assert.throws(() => decodeDraft(JSON.stringify(draft)));
});

test('editing sentence text relocates an unambiguous blank, editing translation preserves them', () => {
  const { materialChanges, changeSentence, exampleError } = require('../src/vocabulary/card-materials.ts');
  const example = { id: 'e', text: 'I went home.', translation: null, gap: { start: 2, end: 6 } };
  const changed = changeSentence(example, 'Yesterday I went home.', 'go', 'en');
  assert.deepEqual(changed.gap, { start: 12, end: 16 });
  assert.equal(changeSentence(example, 'I went and went.', 'go', 'en').gap, null);
  const updated = { ...example, translation: 'Вчера я пошёл домой.' };
  assert.deepEqual(materialChanges([updated], undefined, [example]).examples, [updated]);
  assert.deepEqual(materialChanges([], undefined, [example]).removedExampleIds, ['e']);
  assert.deepEqual(materialChanges(undefined, undefined, [example]).removedExampleIds, undefined);
  assert.ok(exampleError([{ ...updated, text: '' }], [example]));
  assert.ok(exampleError([example, { ...example, id: 'new', ai: true }], [example]));
});

test('image cleanup only owns generated names and keeps older image references readable', () => {
  const { isImageName, isManagedImageName } = require('../src/media/image-name.ts');
  assert.equal(isImageName('a123.jpg'), true);
  assert.equal(isManagedImageName('a123.jpg'), false);
  const id = '1c06cfda-d8d1-44db-ac93-dc4844ea2c8a';
  for (const ext of ['jpg', 'png', 'webp', 'heic']) assert.equal(isManagedImageName(id + '.' + ext), true);
  for (const name of [null, '../' + id + '.jpg', id + '.txt', id + '.jpg.bak']) {
    assert.equal(isImageName(name), false);
    assert.equal(isManagedImageName(name), false);
  }
});
