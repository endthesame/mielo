import { DownloadError } from '../../downloads/errors';
import { Directory, File, type FileHandle } from 'expo-file-system';
import { Gunzip } from 'fflate';

// The release archive contains these regular USTAR files and no directory entries.
const legacyFiles = {
  'sj.morph': 8462892,
  'contraction.dict': 521,
  'default.dict': 3090551,
  'dialect.dict': 644,
  'multi.dict': 12064440,
  'typo.dict': 395,
  'combiningRule.txt': 3480,
  'cong.mdl': 75854705,
  'extract.mdl': 17370,
  'nounchr.mdl': 9734234,
} as const;

export const modelManifests = {
  '0.25.0': legacyFiles,
  '0.26.0': {
    ...legacyFiles,
    'sj.morph': 8682238,
    'combiningRule.txt': 3732,
    'cong.mdl': 92814558,
  },
} as const;

export type ModelVersion = keyof typeof modelManifests;

export async function extractModel(archive: File, destination: Directory, version: ModelVersion, signal?: AbortSignal) {
  const modelFiles = modelManifests[version];
  const block = new Uint8Array(512);
  const seen = new Set<string>();
  let headerSize = 0;
  let remaining = 0;
  let padding = 0;
  let output: FileHandle | undefined;
  let ended = false;
  const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes).split('\0')[0].trim();
  const unzip = new Gunzip((chunk) => {
    let offset = 0;
    while (offset < chunk.length) {
      if (ended) {
        if (chunk.subarray(offset).some((byte) => byte !== 0)) throw new DownloadError('damaged');
        return;
      }
      if (remaining > 0 && output) {
        const length = Math.min(remaining, chunk.length - offset);
        output.writeBytesSync(chunk.subarray(offset, offset + length));
        offset += length;
        remaining -= length;
        if (remaining === 0) { output.close(); output = undefined; }
        continue;
      }
      if (padding > 0) {
        const length = Math.min(padding, chunk.length - offset);
        padding -= length;
        offset += length;
        continue;
      }
      const length = Math.min(block.length - headerSize, chunk.length - offset);
      block.set(chunk.subarray(offset, offset + length), headerSize);
      offset += length;
      headerSize += length;
      if (headerSize !== block.length) continue;
      headerSize = 0;
      if (block.every((byte) => byte === 0)) { ended = true; continue; }

      const path = ascii(block.subarray(0, 100));
      const name = path.slice('models/cong/base/'.length);
      const size = parseInt(ascii(block.subarray(124, 136)), 8);
      if (path !== 'models/cong/base/' + name || !Object.hasOwn(modelFiles, name) ||
        (block[156] !== 0 && block[156] !== 48) || seen.has(name) ||
        size !== modelFiles[name as keyof typeof modelFiles]) throw new DownloadError('damaged');
      seen.add(name);
      const file = new File(destination, name);
      file.create();
      output = file.open();
      remaining = size;
      padding = (512 - size % 512) % 512;
    }
  });

  const archiveSize = archive.size;
  const input = archive.open();
  try {
    let length = 0;
    while (length < archiveSize) {
      const chunk = await input.readBytes(256 * 1024);
      signal?.throwIfAborted();
      if (!chunk.length) throw new DownloadError('damaged');
      length += chunk.length;
      unzip.push(chunk, length === archiveSize);
    }
    if (!ended || seen.size !== Object.keys(modelFiles).length) throw new DownloadError('damaged');
  } finally {
    output?.close();
    input.close();
  }
}
