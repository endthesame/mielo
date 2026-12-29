import type { File } from 'expo-file-system';
import { DownloadError } from '../downloads/errors';
import { downloadFile } from '../downloads/file';

// null marks the transition from network transfer to local verification.
export type DownloadProgress = (percent: number | null) => void;

export async function downloadVerifiedFile(
  source: { url: string; size: number; sha256: string },
  destination: File,
  onProgress: DownloadProgress,
  signal?: AbortSignal,
  unpackedSize = 0,
) {
  let percent = 0;
  onProgress(percent);
  await downloadFile(source.url, destination, {
    signal,
    requiredSpace: source.size + unpackedSize,
    onProgress: ({ bytesWritten }) => {
      const next = Math.min(100, Math.floor(bytesWritten / source.size * 100));
      if (next <= percent) return;
      percent = next;
      onProgress(percent);
    },
  });
  signal?.throwIfAborted();
  onProgress(null);
  if (destination.size !== source.size || await destination.digest('SHA-256') !== source.sha256) {
    throw new DownloadError('damaged');
  }
  signal?.throwIfAborted();
}
