import { t } from '../i18n/messages';
import { File, Paths } from 'expo-file-system';
import { initWhisper } from 'whisper.rn/index';
import type { SpeechEngine, SpeechLanguage, SpeechRequest } from './speech-engine';
import { LiveTranscriber } from './live-transcriber';
import { whisperTinyMultilingual } from './whisper-models';
import { createModelIntegrity } from './model-integrity';
import { cleanWhisperTranscript } from './whisper-transcript';

const MODEL_URL = process.env.EXPO_PUBLIC_WHISPER_MODEL_URL;
const MODEL_SHA256 = process.env.EXPO_PUBLIC_WHISPER_MODEL_SHA256 ?? '';
const MODEL_SIZE = Number(process.env.EXPO_PUBLIC_WHISPER_MODEL_SIZE);
export const whisperDownloadSize = MODEL_URL?.startsWith('https://') && Number.isSafeInteger(MODEL_SIZE)
  && MODEL_SIZE > 0 && /^[a-f0-9]{64}$/u.test(MODEL_SHA256) ? MODEL_SIZE : null;
const integrity = createModelIntegrity(MODEL_SIZE, MODEL_SHA256);

function whisperLanguage(language: SpeechLanguage): string {
  if (!whisperTinyMultilingual.supportedLanguages.includes(language)) {
    throw new Error(t("The current model doesn’t support this language."));
  }
  return language === 'jv' ? 'jw' : language;
}

let modelTask: Promise<File> | undefined;

async function getModel(onStatus: (message: string) => void, signal?: AbortSignal): Promise<File> {
  const operation = (modelTask ?? Promise.resolve()).catch(() => undefined).then(() => verifyOrDownload(onStatus, signal));
  modelTask = operation;
  try { return await operation; }
  finally { if (modelTask === operation) modelTask = undefined; }
}

async function verifyOrDownload(onStatus: (message: string) => void, signal?: AbortSignal): Promise<File> {
  if (signal?.aborted) throw new Error('Model preparation cancelled');
  const model = new File(Paths.document, 'ggml-tiny.bin');
  const temporary = new File(Paths.cache, 'ggml-tiny-download.bin');

  onStatus(t("Checking model…"));
  if (await integrity.verify(model)) return model;
  if (!MODEL_URL || !whisperDownloadSize) throw new Error(t("Model download is unavailable in this build."));
  integrity.clear();
  if (model.exists) model.delete();
  if (temporary.exists) temporary.delete();

  let moved = false;
  try {
    onStatus(t("Downloading model. This may take a few minutes…"));
    try {
      await File.downloadFileAsync(MODEL_URL, temporary, {
        signal,
        onProgress: ({ bytesWritten, totalBytes }) => {
          if (totalBytes > 0) onStatus(t("Downloading model: {percent}%", { percent: Math.min(100, Math.round(bytesWritten / totalBytes * 100)) }));
        },
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      console.error('Model download failed:', error);
      throw new Error(t("Couldn’t download the model. Check your internet connection and try again."));
    }
    onStatus(t("Verifying model integrity…"));
    if (!(await integrity.verify(temporary))) throw new Error(t("The downloaded model is damaged. Try again."));
    if (signal?.aborted) throw new Error('Model preparation cancelled');
    const verifiedTemporary = integrity.fingerprint(temporary);
    temporary.move(model);
    integrity.moved(verifiedTemporary, model);
    moved = true;
    return model;
  } finally {
    if (!moved && temporary.exists) temporary.delete();
  }
}

export async function prepareWhisperModel(onStatus: (message: string) => void, signal?: AbortSignal): Promise<void> {
  await getModel(onStatus, signal);
}

export function getWhisperModelInfo() {
  const model = new File(Paths.document, 'ggml-tiny.bin');
  if (!model.exists) return null;
  const size = model.size;
  return { complete: size > 0 && size === MODEL_SIZE };
}

export function deleteWhisperModel(): void {
  if (modelTask) throw new Error('Whisper model preparation is in progress');
  integrity.clear();
  const model = new File(Paths.document, 'ggml-tiny.bin');
  if (model.exists) model.delete();
}

function decodeOptions(request: SpeechRequest) {
  return {
    language: whisperLanguage(request.language), translate: false, temperature: 0,
    beamSize: 3, prompt: request.hints.length ? request.hints.join(', ') : undefined,
  };
}

export const whisperEngine: SpeechEngine = {
  async checkAvailability(language) {
    if (!whisperTinyMultilingual.supportedLanguages.includes(language)) return 'unsupported';
    return getWhisperModelInfo()?.complete ? 'ready' : 'download';
  },
  async transcribe(uri, request, onStatus) {
    const options = decodeOptions(request);
    const model = await getModel(onStatus, request.signal);
    if (request.signal?.aborted) throw new Error('Recognition cancelled');
    onStatus(t("Loading model into memory…"));
    const context = await initWhisper({ filePath: model.uri, useGpu: false });
    try {
      if (request.signal?.aborted) throw new Error('Recognition cancelled');
      const job = context.transcribe(uri, options);
      const abort = () => { void job.stop().catch(console.warn); };
      request.signal?.addEventListener('abort', abort, { once: true });
      try {
        const { result } = await job.promise;
        const text = cleanWhisperTranscript(result);
        return { candidates: text ? [text] : [] };
      } finally {
        request.signal?.removeEventListener('abort', abort);
      }
    } finally {
      await context.release();
    }
  },
  async startLive(request, onText, onError, onStatus) {
    const options = decodeOptions(request);
    const model = await getModel(onStatus, request.signal);
    if (request.signal?.aborted) throw new Error('Recognition cancelled');
    onStatus(t("Loading model into memory…"));
    const context = await initWhisper({ filePath: model.uri, useGpu: false });
    let job: ReturnType<typeof context.transcribeData> | undefined;
    let closing: Promise<void> | undefined;
    let closed = false;
    async function decode(audio: ArrayBuffer) {
      if (closed) return '';
      const current = context.transcribeData(audio, options);
      job = current;
      try { return cleanWhisperTranscript((await current.promise).result); }
      finally { if (job === current) job = undefined; }
    }
    const transcriber = new LiveTranscriber(decode, onText, onError, Date.now, request.trackPhrase);
    let final: Promise<string> | undefined;
    return {
      pushAudio: (audio) => transcriber.pushAudio(audio),
      async finish(audio) {
        await transcriber.close();
        final ??= decode(audio);
        const text = await final;
        return { candidates: text ? [text] : [] };
      },
      close() {
        closed = true;
        closing ??= (async () => {
          try {
            await job?.stop();
          } finally {
            await transcriber.close();
            await final?.catch(() => {});
            await context.release();
          }
        })();
        return closing;
      },
    };
  },
};
