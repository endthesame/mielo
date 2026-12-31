import { downloadVerifiedFile, type DownloadProgress } from '../../downloads/verified-file';
import { DownloadError } from '../../downloads/errors';
import { Directory, File, Paths } from 'expo-file-system';
import { Kiwi } from 'kiwi-nlp-expo';
import { extractModel, modelManifests, type ModelVersion } from './model-archive';

const kiwiModelSize = Number(process.env.EXPO_PUBLIC_KIWI_MODEL_SIZE);
const archiveUrl = process.env.EXPO_PUBLIC_KIWI_MODEL_URL;
const archiveHash = process.env.EXPO_PUBLIC_KIWI_MODEL_SHA256 ?? '';

export const kiwiDownloadSize = archiveUrl?.startsWith('https://') && Number.isSafeInteger(kiwiModelSize)
  && kiwiModelSize > 0 && /^[a-f0-9]{64}$/u.test(archiveHash) ? kiwiModelSize : null;

const modelRoot = () => new Directory(Paths.document, 'korean-examples');
const modelDirectory = (version: ModelVersion) => new Directory(modelRoot(), 'kiwi-cong-' + version);
const supportedVersions = ['0.26.0', '0.25.0'] as const;
// Existing builds may still point to the previous official archive.
const downloadVersion: ModelVersion = archiveUrl?.split(/[?#]/u)[0].endsWith('/kiwi_model_v0.25.0_base.tgz') ? '0.25.0' : '0.26.0';
let download: Promise<void> | undefined;
let engine: Kiwi | undefined;

export function getKiwiModelInfo() {
  const version = supportedVersions.find((candidate) => modelDirectory(candidate).exists);
  if (!version) return null;
  const installed = modelDirectory(version);
  const complete = Object.entries(modelManifests[version]).every(([name, size]) => new File(installed, name).size === size);
  return { complete, version, downloadSize: version === downloadVersion ? kiwiDownloadSize : null };
}

export function hasKiwiModel() {
  return getKiwiModelInfo()?.complete ?? false;
}

export function prepareKiwiModel(onProgress: DownloadProgress, signal?: AbortSignal) {
  if (hasKiwiModel()) return Promise.resolve();
  if (download) return download;
  download = installModel(onProgress, signal).finally(() => { download = undefined; });
  return download;
}

async function installModel(onProgress: DownloadProgress, signal?: AbortSignal) {
  if (!archiveUrl || !kiwiDownloadSize) throw new DownloadError('unavailable');
  const root = modelRoot();
  const installed = modelDirectory(downloadVersion);
  const archive = new File(Paths.cache, 'mielo-kiwi-cong.tgz');
  const staged = new Directory(root, 'kiwi-cong-staging');
  try {
    if (archive.exists) archive.delete();
    if (staged.exists) staged.delete();
    const unpackedSize = Object.values(modelManifests[downloadVersion]).reduce((sum, size) => sum + size, 0);
    await downloadVerifiedFile({ url: archiveUrl, size: kiwiDownloadSize, sha256: archiveHash },
      archive, onProgress, signal, unpackedSize);
    staged.create({ intermediates: true });
    await extractModel(archive, staged, downloadVersion, signal);
    signal?.throwIfAborted();
    await removeInstalledModels();
    staged.move(installed);
  } finally {
    if (archive.exists) archive.delete();
    // move() updates the Directory instance URI. Check the original staging path.
    const leftover = new Directory(root, 'kiwi-cong-staging');
    if (leftover.exists) leftover.delete();
  }
}

export async function tokenizeKorean(text: string) {
  if (!engine) {
    const installed = getKiwiModelInfo();
    if (!installed?.complete) throw new DownloadError('unavailable');
    engine = new Kiwi({ modelPath: modelDirectory(installed.version).uri, modelType: 'cong' });
  }
  return engine.tokenize(text);
}

export async function unloadKiwi() {
  const current = engine;
  engine = undefined;
  await current?.unload();
}

async function removeInstalledModels() {
  await unloadKiwi();
  for (const version of supportedVersions) {
    const directory = modelDirectory(version);
    if (directory.exists) directory.delete();
  }
}

export async function deleteKiwiModel() {
  if (download) throw new Error('Kiwi download is in progress');
  await removeInstalledModels();
}
