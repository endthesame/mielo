import { File, type Directory } from 'expo-file-system';
import { Unzip, UnzipInflate } from 'fflate';
import { Lindera } from 'lindera-expo';
import { DownloadError } from '../../downloads/errors';

const spec = Lindera.recommendedDictionary;

export async function extractDictionary(archive: File, output: Directory, signal?: AbortSignal) {
  const extracted = new Set<string>();
  let rootSeen = false;
  let closeEntry: (() => void) | undefined;
  const unzip = new Unzip(entry => {
    if (entry.name === spec.root) {
      if (rootSeen || entry.originalSize !== 0) throw new DownloadError('damaged');
      rootSeen = true;
      return;
    }

    const name = entry.name.slice(spec.root.length);
    const expected = Object.hasOwn(spec.files, name) ? spec.files[name] : undefined;
    if (!entry.name.startsWith(spec.root) || !expected || extracted.has(name) ||
        entry.originalSize !== expected.size || closeEntry) {
      throw new DownloadError('damaged');
    }

    extracted.add(name);
    const file = new File(output, name);
    file.create();
    const stream = file.open();
    closeEntry = () => stream.close();
    let written = 0;
    entry.ondata = (error, data, final) => {
      if (error) throw error;
      written += data.length;
      if (written > expected.size) throw new DownloadError('damaged');
      stream.writeBytesSync(data);
      if (final) {
        stream.close();
        closeEntry = undefined;
        if (written !== expected.size) throw new DownloadError('damaged');
      }
    }
    entry.start();
  });
  unzip.register(UnzipInflate);

  const compressed = archive.open();
  try {
    let remaining = spec.size;
    while (remaining > 0) {
      signal?.throwIfAborted();
      const chunk = await compressed.readBytes(Math.min(remaining, 64 * 1024));
      if (chunk.length === 0) throw new DownloadError('damaged');
      remaining -= chunk.length;
      unzip.push(chunk, remaining === 0);
    }
  } finally {
    closeEntry?.();
    compressed.close();
  }

  if (!rootSeen || extracted.size !== Object.keys(spec.files).length) {
    throw new DownloadError('damaged');
  }
  for (const [name, expected] of Object.entries(spec.files)) {
    signal?.throwIfAborted();
    const file = new File(output, name);
    if (file.size !== expected.size || await file.digest('SHA-256') !== expected.sha256) {
      throw new DownloadError('damaged');
    }
  }
}
