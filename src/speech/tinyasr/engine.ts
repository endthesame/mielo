import { getTinyASR, renderWords } from 'tinyasr-expo';
import { t } from '../../i18n/messages';
import type { SpeechEngine, SpeechRequest } from '../speech-engine';
import { packFor, recognitionCode, vad, type Pack } from './models';
import { clearStaging, installPack, packInfo, removePack, verifiedPaths } from './storage';
import { createTinyStream } from './live';

const native = getTinyASR();
export const tinyAvailable = !!native;
let loaded: Pack | undefined;
let active = false;
let evict = false;
let queue = Promise.resolve();

// The native module owns one model. Keep load + start atomic with respect to file operations.
function exclusive<T>(job: () => Promise<T>) {
  const task = queue.then(job);
  queue = task.then(() => {}, () => {});
  return task;
}

async function unload() {
  if (!loaded) return;
  await native?.unload();
  loaded = undefined;
}

export function releaseTinyModel() {
  return exclusive(async () => {
    if (active) evict = true;
    else await unload();
  });
}

function requireIdle() {
  if (active) throw new Error(t('Couldn’t start speech recognition.'));
}

export function cleanTinyStaging() {
  return exclusive(async () => clearStaging());
}

export function prepareTinyPack(pack: Pack, status: (text: string) => void, signal: AbortSignal) {
  return exclusive(async () => {
    requireIdle();
    await unload();
    await installPack(pack, status, signal);
  });
}

export function deleteTinyPack(pack: Pack) {
  return exclusive(async () => {
    requireIdle();
    await unload();
    removePack(pack);
  });
}

function selectPack(language: string) {
  return packFor(language, pack => packInfo(pack).ready, loaded);
}

async function load({ language, signal }: SpeechRequest, status: (text: string) => void) {
  requireIdle();
  const pack = selectPack(language);
  const code = recognitionCode(language);
  if (!native || !pack || signal?.aborted) throw new Error(t('The selected speech recognition option doesn’t support this language.'));
  if (pack !== loaded) {
    status(t('Checking language pack…'));
    const paths = await verifiedPaths(pack);
    if (!paths || signal?.aborted) throw new Error(t('Check the language pack in Downloads.'));
    await unload();
    status(t('Preparing speech recognition…'));
    try {
      const languages = await native.load(paths.model, paths.vad);
      if (!languages.includes(code) || !pack.languages.every(lang => languages.includes(recognitionCode(lang)))) throw new Error('Unexpected languages');
      loaded = pack;
    } catch {
      await native.unload();
      throw new Error(t('Couldn’t start speech recognition.'));
    }
  }
  return { asr: native, code };
}

export const tinyEngine: SpeechEngine = {
  releaseIdleModel: releaseTinyModel,
  languageDownload(language) {
    const pack = selectPack(language);
    if (!native || !pack) return;
    const bytes = packInfo(pack).download;
    if (!bytes) return;
    return { languages: pack.languages, bytes, install: (status, signal) => prepareTinyPack(pack, status, signal) };
  },
  async checkAvailability(language) {
    if (!native) return 'unavailable';
    const pack = selectPack(language);
    if (!pack) return 'unsupported';
    if (!pack.model || !vad) return 'unavailable';
    if (loaded === pack) return 'ready';
    return packInfo(pack).ready ? 'ready' : 'download';
  },
  transcribe(uri, request, status) {
    return exclusive(async () => {
      const { asr, code } = await load(request, status);
      try {
        if (request.signal?.aborted) return { candidates: [] };
        const text = renderWords(await asr.transcribe(uri, code, request.hints)).trim();
        return { candidates: !request.signal?.aborted && text ? [text] : [] };
      } finally { await unload(); }
    });
  },
  startLive(request, onText, onError, status) {
    return exclusive(async () => {
      const { asr, code } = await load(request, status);
      if (request.signal?.aborted) throw new Error('Cancelled');
      const session = await asr.start(code, request.hints);
      active = true;
      return createTinyStream(session, renderWords, onText, onError, () => {
        active = false;
        if (evict) {
          evict = false;
          void releaseTinyModel().catch(console.warn);
        }
      });
    });
  },
};
