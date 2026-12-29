const { test } = require('node:test');
const assert = require('node:assert/strict');
const { asDownloadError, DownloadError, requireSpace } = require('../src/downloads/errors.ts');
const { runTransfer } = require('../src/downloads/transfer.ts');

const onProgress = () => {};

test('HTTP responses from Expo on iOS and Android take precedence over a generic connection error', async () => {
  for (const status of ['response has status 404', 'response has status: 503', 'response has status 403']) {
    const cause = Object.assign(new Error('Unable to download a file: ' + status), { code: 'ERR_UNABLE_TO_DOWNLOAD' });
    await assert.rejects(runTransfer(async () => { throw cause; }, { onProgress }), { kind: 'server' });
  }
  const offline = Object.assign(new Error('인터넷 연결이 오프라인 상태입니다.'), { code: 'ERR_UNABLE_TO_DOWNLOAD' });
  assert.equal(asDownloadError(offline).kind, 'network');
  const other = asDownloadError(new Error('private file path'));
  assert.equal(other.kind, 'unknown');
  assert.doesNotMatch(other.message, /private file path/);
});

test('insufficient storage, damaged files and unavailable configuration stay distinct', () => {
  assert.throws(() => requireSpace(499, 500), { kind: 'storage' });
  requireSpace(500, 500);
  assert.equal(asDownloadError(new Error('write failed: ENOSPC')).kind, 'storage');
  for (const kind of ['damaged', 'unavailable']) {
    const failure = new DownloadError(kind);
    assert.equal(asDownloadError(failure), failure);
  }
});

function pendingTransfer(options) {
  let native;
  const task = runTransfer(transfer => new Promise((resolve, reject) => {
    native = { ...transfer, resolve };
    transfer.signal.addEventListener('abort', () => reject(new Error('native abort')), { once: true });
  }), options);
  return { task, native };
}

test('a stalled request aborts even before the first byte arrives', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { task, native } = pendingTransfer({ onProgress });
  t.mock.timers.tick(60_000);
  assert.equal(native.signal.aborted, true);
  await assert.rejects(task, { kind: 'timeout' });
});

test('only increasing byte counts reset the inactivity timeout', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const reports = [];
  const { task, native } = pendingTransfer({ onProgress: p => reports.push(p.bytesWritten) });
  t.mock.timers.tick(50_000);
  native.onProgress({ bytesWritten: 32, totalBytes: -1 });
  t.mock.timers.tick(50_000);
  assert.equal(native.signal.aborted, false);
  native.onProgress({ bytesWritten: 32, totalBytes: -1 });
  t.mock.timers.tick(10_000);
  await assert.rejects(task, { kind: 'timeout' });
  assert.deepEqual(reports, [32]);
});

test('manual cancellation propagates without a timeout and a completed retry releases timers and listeners', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = new AbortController();
  const { task, native } = pendingTransfer({ onProgress, signal: first.signal });
  first.abort();
  assert.equal(native.signal.aborted, true);
  await assert.rejects(task, /native abort/);
  await assert.rejects(runTransfer(() => assert.fail('must not start'), { signal: first.signal, onProgress }), /cancelled/);
  const next = new AbortController();
  const retry = pendingTransfer({ onProgress, signal: next.signal });
  retry.native.resolve();
  await retry.task;
  next.abort();
  t.mock.timers.tick(120_000);
  assert.equal(retry.native.signal.aborted, false);
});
