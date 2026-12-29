import { t, type Message } from '../i18n/messages';

const messages = {
  network: 'Couldn’t connect. Check your internet connection and try again.',
  server: 'The file is unavailable on the server. Try again later.',
  timeout: 'The download stalled. Check your connection and try again.',
  storage: 'Not enough space. Free up some space on your device and try again.',
  damaged: 'The downloaded file failed verification. Download it again.',
  unavailable: 'Downloads are currently unavailable.',
  unknown: 'Couldn’t complete the download. Try again later.',
} satisfies Record<string, Message>;

export class DownloadError extends Error {
  constructor(readonly kind: keyof typeof messages) {
    super(t(messages[kind]));
  }
}

export function requireSpace(available: number, required: number) {
  if (available < required) throw new DownloadError('storage');
}

export function asDownloadError(reason: unknown): DownloadError {
  if (reason instanceof DownloadError) return reason;
  const code = reason && typeof reason === 'object' && 'code' in reason ? reason.code : undefined;
  const detail = reason instanceof Error ? reason.message : '';
  // Expo File.downloadFileAsync embeds the status in the native exception on iOS and Android.
  if (/response has status:? [345]\d{2}\b/i.test(detail)) return new DownloadError('server');
  if (code === 'ENOSPC' || /\bENOSPC\b/.test(detail)) return new DownloadError('storage');
  if (code === 'ETIMEDOUT') return new DownloadError('timeout');
  if (code === 'ERR_UNABLE_TO_DOWNLOAD' || detail.includes('Unable to download a file:')) {
    return new DownloadError('network');
  }
  return new DownloadError('unknown');
}
