import { downloadFile } from '../../downloads/file';
import { DownloadError } from '../../downloads/errors';
import { requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { Gunzip } from 'fflate';
import { t } from '../../i18n/messages';
import { createModelIntegrity } from '../model-integrity';
import { packs, vad, type Artifact, type Pack } from './models';

const storage = requireOptionalNativeModule<{ prepareModelDirectory(): Promise<string> }>('MieloSpeech');
const directory = () => new Directory(Paths.document, 'speech-models', 'tinyasr');
const fileFor = (item: Artifact) => new File(directory(), item.filename);
const damaged = new Set<string>();
const checks = new Map<string, ReturnType<typeof createModelIntegrity>>();

function integrity(item: Artifact) {
  let check = checks.get(item.filename);
  if (!check) {
    check = createModelIntegrity(item.size, item.hash);
    checks.set(item.filename, check);
  }
  return check;
}

function versions(name: string) {
  const dir = directory();
  return dir.exists ? dir.list().filter((file): file is File =>
    file instanceof File && file.name.startsWith(name + '-') && !file.name.endsWith('.part')) : [];
}

function complete(item: Artifact) {
  const file = fileFor(item);
  return !damaged.has(item.filename) && file.exists && file.size === item.size;
}

export function packInfo(pack: Pack) {
  const { model } = pack;
  const files = versions(pack.id);
  const download = model && vad ? (complete(model) ? 0 : model.archiveSize) + (complete(vad) ? 0 : vad.archiveSize) : null;
  const ready = download === 0;
  return { ready, download, installed: files.reduce((total, file) => total + file.size, 0) };
}

export function sharedSize() {
  return versions('vad').reduce((total, file) => total + file.size, 0);
}

function checkCancelled(signal: AbortSignal) {
  if (signal.aborted) throw new Error('Cancelled');
}

async function unpack(archive: File, target: File, expected: number, signal: AbortSignal) {
  target.create();
  const output = target.open();
  try {
    let written = 0;
    const gzip = new Gunzip(chunk => {
      written += chunk.length;
      if (written > expected) throw new DownloadError('damaged');
      output.writeBytesSync(chunk);
    });
    const length = archive.size;
    const input = archive.open();
    try {
      let read = 0;
      while (read < length) {
        checkCancelled(signal);
        const chunk = await input.readBytes(128 * 1024);
        if (!chunk.length) throw new DownloadError('damaged');
        read += chunk.length;
        gzip.push(chunk, read === length);
      }
      if (written !== expected) throw new DownloadError('damaged');
    } finally { input.close(); }
  } finally { output.close(); }
}

function remove(file: File) {
  if (file.exists) file.delete();
}

async function verifyInstalled(item: Artifact) {
  const valid = await integrity(item).verify(fileFor(item));
  if (valid) damaged.delete(item.filename);
  else damaged.add(item.filename);
  return valid;
}

export async function verifiedPaths(pack: Pack) {
  if (!pack.model || !vad) return null;
  const valid = await Promise.all([verifyInstalled(pack.model), verifyInstalled(vad)]);
  if (!valid.every(Boolean)) return null;
  return { model: fileFor(pack.model).uri, vad: fileFor(vad).uri };
}

export function clearStaging() {
  const dir = directory();
  if (!dir.exists) return;
  for (const file of dir.list()) if (file instanceof File && file.name.endsWith('.part')) remove(file);
}

export async function installPack(pack: Pack, status: (text: string) => void, signal: AbortSignal) {
  if (!pack.model || !vad || !storage) throw new DownloadError('unavailable');
  const dir = new Directory(await storage.prepareModelDirectory(), 'tinyasr');
  dir.create({ idempotent: true });
  clearStaging();
  status(t('Checking language pack…'));
  const needed: Artifact[] = [];
  for (const item of [vad, pack.model]) {
    if (!await verifyInstalled(item)) needed.push(item);
  }
  checkCancelled(signal);
  const total = needed.reduce((n, item) => n + item.archiveSize, 0);
  // Archives are removed after extraction. Staged outputs coexist until the pack is complete.
  let remaining = needed.reduceRight((peak, item) => item.size + Math.max(item.archiveSize, peak), 0);
  let downloaded = 0;
  const archive = new File(dir, 'archive.part');
  const staged = needed.map(item => ({ item, output: new File(dir, item.name + '.part') }));
  try {
    for (const { item, output } of staged) {
      checkCancelled(signal);
      await downloadFile(item.url, archive, {
        requiredSpace: remaining,
        signal, onProgress: ({ bytesWritten }) => {
          if (!signal.aborted) status(t('Downloading language pack… {percent}%', {
            percent: Math.min(100, Math.floor(100 * (downloaded + bytesWritten) / total)),
          }));
        },
      });
      downloaded += item.archiveSize;
      checkCancelled(signal);
      status(t('Checking downloaded files…'));
      if (!await createModelIntegrity(item.archiveSize, item.archiveHash).verify(archive)) {
        throw new DownloadError('damaged');
      }
      await unpack(archive, output, item.size, signal);
      remove(archive);
      remaining -= item.size;
      if (!await integrity(item).verify(output)) throw new DownloadError('damaged');
    }
    checkCancelled(signal);
    // Keep existing versions until both dependencies pass validation.
    for (const { item, output } of staged) {
      const file = fileFor(item);
      const check = integrity(item);
      const fingerprint = check.fingerprint(output);
      remove(file);
      output.move(file);
      check.moved(fingerprint, file);
      damaged.delete(item.filename);
    }
    for (const item of [pack.model, vad]) {
      for (const file of versions(item.name)) if (file.name !== item.filename) remove(file);
    }
  } finally {
    remove(archive);
    // File.move mutates the source URI. Only remove staging paths.
    for (const { item } of staged) remove(new File(dir, item.name + '.part'));
  }
}

export function removePack(pack: Pack) {
  if (pack.model) integrity(pack.model).clear();
  versions(pack.id).forEach(remove);
  if (!packs.some(other => versions(other.id).length)) {
    if (vad) integrity(vad).clear();
    versions('vad').forEach(remove);
  }
}
