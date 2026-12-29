import { downloadFile } from '../downloads/file';
import { DownloadError } from '../downloads/errors';
import { t } from '../i18n/messages';
import { Directory, File, Paths } from 'expo-file-system';
import { Kiwi } from 'kiwi-nlp-expo';
import { extractModel, modelFiles } from './model-archive';

const kiwiModelSize = Number(process.env.EXPO_PUBLIC_KIWI_MODEL_SIZE);
const archiveUrl = process.env.EXPO_PUBLIC_KIWI_MODEL_URL;
const archiveHash = process.env.EXPO_PUBLIC_KIWI_MODEL_SHA256 ?? '';

export const kiwiDownloadSize = archiveUrl?.startsWith('https://') && Number.isSafeInteger(kiwiModelSize)
  && kiwiModelSize > 0 && /^[a-f0-9]{64}$/u.test(archiveHash) ? kiwiModelSize : null;

const modelRoot = () => new Directory(Paths.document, 'korean-examples');
const installedModel = () => new Directory(modelRoot(), 'kiwi-cong-0.25.0');
const engine = () => new Kiwi({ modelPath: installedModel().uri, modelType: 'cong' });
let download: Promise<void> | undefined;

export function getKiwiModelInfo() {
  const installed = installedModel();
  if (!installed.exists) return null;
  const complete = Object.entries(modelFiles).every(([name, size]) => new File(installed, name).size === size);
  return { complete };
}

export function hasKiwiModel() {
  return getKiwiModelInfo()?.complete ?? false;
}

export function prepareKiwiModel(onStatus: (status: string) => void) {
  if (hasKiwiModel()) return Promise.resolve();
  if (download) return download;
  download = installModel(onStatus).finally(() => { download = undefined; });
  return download;
}

async function installModel(onStatus: (status: string) => void) {
  if (!archiveUrl || !kiwiDownloadSize) throw new DownloadError('unavailable');
  const root = modelRoot();
  const installed = installedModel();
  const archive = new File(Paths.cache, 'mielo-kiwi-cong.tgz');
  const staged = new Directory(root, 'kiwi-cong-staging');
  try {
    if (archive.exists) archive.delete();
    if (staged.exists) staged.delete();
    onStatus(t("Downloading Kiwi model…"));
    await downloadFile(archiveUrl, archive, {
      requiredSpace: kiwiModelSize + Object.values(modelFiles).reduce((sum, size) => sum + size, 0),
      onProgress: ({ bytesWritten }) => onStatus(t("Downloading Kiwi model… {percent}%", { percent: Math.min(100, Math.round(bytesWritten / kiwiModelSize * 100)) })),
    });
    if (archive.size !== kiwiModelSize || await archive.digest('SHA-256') !== archiveHash) {
      throw new DownloadError('damaged');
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
