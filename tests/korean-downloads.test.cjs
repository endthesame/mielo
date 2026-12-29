const assert = require('node:assert/strict');
const { test } = require('node:test');

// Replace only the native file transfer. Keep the actual progress and integrity checks.
const transfer = require.resolve('../src/downloads/file.ts');
require.cache[transfer] = { exports: { downloadFile: (_, file, options) => file.receive(options) } };
const { downloadVerifiedFile } = require('../src/korean-examples/download.ts');
delete require.cache[transfer];

const source = { url: 'https://example.com/archive', size: 1000, sha256: 'expected' };

test('Korean downloads reserve unpacking space and report progress without Content-Length', async () => {
  const progress = [];
  const file = {
    size: source.size,
    receive({ requiredSpace, onProgress }) {
      assert.equal(requiredSpace, 3000);
      for (const bytesWritten of [1, 200, 201, 199, 1000]) onProgress({ bytesWritten, totalBytes: -1 });
    },
    async digest(algorithm) {
      assert.equal(algorithm, 'SHA-256');
      assert.equal(progress.at(-1), null);
      return source.sha256;
    },
  };
  await downloadVerifiedFile(source, file, value => progress.push(value), undefined, 2000);
  assert.deepEqual(progress, [0, 20, 100, null]);
});

test('a cancelled transfer or verification never advances to installation and can be retried', async () => {
  for (const stage of ['transfer', 'verification']) {
    const controller = new AbortController();
    const file = {
      size: source.size,
      receive({ signal }) {
        assert.equal(signal, controller.signal);
        if (stage === 'transfer') controller.abort();
      },
      async digest() {
        assert.equal(stage, 'verification');
        controller.abort();
        return source.sha256;
      },
    };
    await assert.rejects(downloadVerifiedFile(source, file, () => {}, controller.signal), { name: 'AbortError' });
  }
  const retry = { size: source.size, receive() {}, digest: async () => source.sha256 };
  await downloadVerifiedFile(source, retry, () => {});
});

test('a truncated or mismatched Korean resource is rejected before installation', async () => {
  const file = { size: 10, receive() {}, digest: async () => 'wrong' };
  await assert.rejects(downloadVerifiedFile(source, file, () => {}), { kind: 'damaged' });
  file.size = source.size;
  await assert.rejects(downloadVerifiedFile(source, file, () => {}), { kind: 'damaged' });
});
