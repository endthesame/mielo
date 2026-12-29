import { File, Paths } from 'expo-file-system';
import { requireSpace } from './errors';
import { runTransfer, type TransferOptions } from './transfer';

export function downloadFile(url: string, destination: File, options: TransferOptions & { requiredSpace: number }) {
  requireSpace(Paths.availableDiskSpace, options.requiredSpace);
  return runTransfer(transfer => File.downloadFileAsync(url, destination, transfer), options);
}
