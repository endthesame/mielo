import type { DownloadProgress } from 'expo-file-system';
import { asDownloadError, DownloadError } from './errors';

export type TransferOptions = { signal?: AbortSignal; onProgress: (progress: DownloadProgress) => void };
type Transfer = (options: Required<TransferOptions>) => Promise<unknown>;
const idleTimeout = 60_000;

export async function runTransfer(start: Transfer, { signal, onProgress }: TransferOptions) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) throw new Error('Download cancelled');
  signal?.addEventListener('abort', cancel, { once: true });
  let written = 0;
  let timer = setTimeout(cancel, idleTimeout);
  try {
    // Wait for native cancellation before the caller removes its staging file.
    await start({
      signal: controller.signal,
      onProgress(progress) {
        if (controller.signal.aborted || progress.bytesWritten <= written) return;
        written = progress.bytesWritten;
        clearTimeout(timer);
        timer = setTimeout(cancel, idleTimeout);
        onProgress(progress);
      },
    });
    if (controller.signal.aborted) throw new Error('Download cancelled');
  } catch (reason) {
    if (signal?.aborted) throw reason;
    if (controller.signal.aborted) throw new DownloadError('timeout');
    throw asDownloadError(reason);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}
