import { Directory, File, Paths } from 'expo-file-system';
import { Lindera } from 'lindera-expo';
import { DownloadError } from '../../downloads/errors';
import { downloadVerifiedFile, type DownloadProgress } from '../../downloads/verified-file';
import { extractDictionary } from './archive';

const spec = Lindera.recommendedDictionary;
const url = process.env.EXPO_PUBLIC_LINDERA_IPADIC_URL;
const size = Number(process.env.EXPO_PUBLIC_LINDERA_IPADIC_SIZE);
const sha256 = process.env.EXPO_PUBLIC_LINDERA_IPADIC_SHA256;
const source = Lindera.isAvailable() && url?.startsWith('https://') && size === spec.size && sha256 === spec.sha256
  ? { url, size, sha256 } : null;
export const dictionaryDownloadSize = source?.size ?? null;
const root = () => new Directory(Paths.document, 'japanese');
const installed = () => new Directory(root(), 'ipadic-' + spec.version);
const staging = () => new Directory(root(), 'staging');
const archive = () => new File(Paths.cache, spec.archive);
let busy = false;
let engine: Lindera | undefined;
let users = 0;


export function dictionaryInfo() {
  const directory = installed();
  if (!directory.exists) return null;
  const complete = Object.entries(spec.files).every(([name, entry]) => new File(directory, name).size === entry.size);
  return { complete, downloadSize: spec.size };
}

// Multiple sentence fields may analyze in parallel. Keep the mapping until the last session closes.
export function openDictionary() {
  if (busy || !Lindera.isAvailable() || !dictionaryInfo()?.complete) return null;
  const active = engine ??= new Lindera({ dictionaryPath: installed().uri });
  users++;
  let closed = false;
  return {
    tokenizeBatch(texts: string[]) {
      if (closed) throw new Error('Dictionary session closed');
      return active.tokenizeBatch(texts);
    },
    async close() {
      if (closed) return;
      closed = true;
      users--;
      if (!users) await active.unload();
    },
  };
}

async function releaseDictionary() {
  // Native unload is queued behind pending analysis, including a timed-out request.
  await engine?.unload();
  engine = undefined;
}

function clearStaging() {
  const zip = archive();
  if (zip.exists) zip.delete();
  const work = staging();
  if (work.exists) work.delete();
}

export async function installDictionary(progress: DownloadProgress, signal?: AbortSignal) {
  if (!source || busy || users) throw new DownloadError('unavailable');
  if (dictionaryInfo()?.complete) return;
  busy = true;
  try {
    await releaseDictionary();
    clearStaging();
    const zip = archive();
    const unpacked = Object.values(spec.files).reduce((sum, file) => sum + file.size, 0);
    await downloadVerifiedFile(source, zip, progress, signal, unpacked);
    const work = staging();
    work.create({ intermediates: true });
    await extractDictionary(zip, work, signal);
    const candidate = new Lindera({ dictionaryPath: work.uri });
    try {
      await candidate.prepare();
    } finally {
      await candidate.unload();
    }
    signal?.throwIfAborted();
    const target = installed();
    if (target.exists) target.delete();
    work.move(target);
  } finally {
    try { clearStaging(); } finally { busy = false; }
  }
}

export async function deleteDictionary() {
  if (busy || users) throw new Error('Dictionary in use');
  busy = true;
  try {
    await releaseDictionary();
    const directory = installed();
    if (directory.exists) directory.delete();
    clearStaging();
  } finally {
    busy = false;
  }
}
