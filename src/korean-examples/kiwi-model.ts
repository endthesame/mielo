import { t } from '../i18n/messages';
import { Directory, File, Paths } from 'expo-file-system';
import { Kiwi } from 'kiwi-nlp-expo';
import { extractModel, modelFiles } from './model-archive';

export const kiwiModelSize = Number(process.env.EXPO_PUBLIC_KIWI_MODEL_SIZE);
const archiveUrl = process.env.EXPO_PUBLIC_KIWI_MODEL_URL;
const archiveHash = process.env.EXPO_PUBLIC_KIWI_MODEL_SHA256 ?? '';

const modelRoot = () => new Directory(Paths.document, 'korean-examples');
const installedModel = () => new Directory(modelRoot(), 'kiwi-cong-0.25.0');
const engine = () => new Kiwi({ modelPath: installedModel().uri, modelType: 'cong' });
let download: Promise<void> | undefined;

export function getKiwiModelSize() {
  const installed = installedModel();
  if (!installed.exists) return null;
  return Object.keys(modelFiles).reduce((size, name) => size + (new File(installed, name).size ?? 0), 0);
}

export function hasKiwiModel() {
  const installed = installedModel();
  return installed.exists && Object.entries(modelFiles).every(([name, size]) => new File(installed, name).size === size);
}

export function prepareKiwiModel(onStatus: (status: string) => void) {
  if (hasKiwiModel()) return Promise.resolve();
  if (download) return download;
  download = installModel(onStatus).finally(() => { download = undefined; });
  return download;
}

async function installModel(onStatus: (status: string) => void) {
  if (!archiveUrl?.startsWith('https://') || !Number.isSafeInteger(kiwiModelSize) || kiwiModelSize <= 0 || !/^[a-f0-9]{64}$/u.test(archiveHash)) throw new Error(t("Model download is unavailable in this build."));
  const root = modelRoot();
  const installed = installedModel();
  const archive = new File(Paths.cache, 'mielo-kiwi-cong.tgz');
  const staged = new Directory(root, 'kiwi-cong-staging');
  try {
    if (archive.exists) archive.delete();
    if (staged.exists) staged.delete();
    onStatus(t("Downloading Kiwi model…"));
    await File.downloadFileAsync(archiveUrl, archive, {
      onProgress: ({ bytesWritten }) => onStatus(t("Downloading Kiwi model… {percent}%", { percent: Math.min(100, Math.round(bytesWritten / kiwiModelSize * 100)) })),
    });
    if (archive.size !== kiwiModelSize || await archive.digest('SHA-256') !== archiveHash) {
      throw new Error('Kiwi archive verification failed');
    }
    onStatus(t("Installing Kiwi model…"));
    staged.create({ intermediates: true });
    await extractModel(archive, staged);
    await unloadKiwi();
    if (installed.exists) installed.delete();
    staged.move(installed);
  } finally {
    if (archive.exists) archive.delete();
    // move() updates the Directory instance URI. Check the original staging path.
    const leftover = new Directory(root, 'kiwi-cong-staging');
    if (leftover.exists) leftover.delete();
  }
}

export const tokenizeKorean = (text: string) => engine().tokenize(text);
export const unloadKiwi = () => engine().unload();

export async function deleteKiwiModel() {
  if (download) throw new Error('Kiwi download is in progress');
  const installed = installedModel();
  await unloadKiwi();
  if (installed.exists) installed.delete();
}
