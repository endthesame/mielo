import { t } from '../i18n/messages';
import { File, Paths } from 'expo-file-system';
import { initWhisper } from 'whisper.rn/index';
import type { SpeechEngine, SpeechLanguage } from './speech-engine';
import { LiveTranscriber } from './live-transcriber';
import { whisperTinyMultilingual } from './whisper-models';
import { createModelIntegrity } from './model-integrity';

const MODEL_URL = process.env.EXPO_PUBLIC_WHISPER_MODEL_URL;
const MODEL_SHA256 = process.env.EXPO_PUBLIC_WHISPER_MODEL_SHA256 ?? '';
const MODEL_SIZE = Number(process.env.EXPO_PUBLIC_WHISPER_MODEL_SIZE);
const integrity = createModelIntegrity(MODEL_SIZE, MODEL_SHA256);

function whisperLanguage(language: SpeechLanguage): string {
  if (!whisperTinyMultilingual.supportedLanguages.includes(language)) {
    throw new Error(t("The current model doesn’t support this language."));
  }
  return language === 'jv' ? 'jw' : language;
}

async function getModel(onStatus: (message: string) => void): Promise<File> {
  const model = new File(Paths.document, 'ggml-tiny.bin');
  const temporary = new File(Paths.cache, 'ggml-tiny-download.bin');

  onStatus(t("Checking model…"));
  if (await integrity.verify(model)) return model;
  if (!MODEL_URL?.startsWith('https://') || !Number.isSafeInteger(MODEL_SIZE) || MODEL_SIZE <= 0 || !/^[a-f0-9]{64}$/u.test(MODEL_SHA256)) throw new Error(t("Model download is unavailable in this build."));
  integrity.clear();
  if (model.exists) model.delete();
  if (temporary.exists) temporary.delete();

  let moved = false;
  try {
    onStatus(t("Downloading model. This may take a few minutes…"));
    try {
      await File.downloadFileAsync(MODEL_URL, temporary, {
        onProgress: ({ bytesWritten, totalBytes }) => {
          if (totalBytes > 0) onStatus(t("Downloading model: {percent}%", { percent: Math.min(100, Math.round(bytesWritten / totalBytes * 100)) }));
        },
      });
    } catch (error) {
      console.error('Model download failed:', error);
      throw new Error(t("Couldn’t download the model. Check your internet connection and try again."));
    }
    onStatus(t("Verifying model integrity…"));
    if (!(await integrity.verify(temporary))) throw new Error(t("The downloaded model is damaged. Try again."));
    const verifiedTemporary = integrity.fingerprint(temporary);
    temporary.move(model);
    integrity.moved(verifiedTemporary, model);
    moved = true;
    return model;
  } finally {
    if (!moved && temporary.exists) temporary.delete();
  }
}

export async function prepareWhisperModel(onStatus: (message: string) => void): Promise<void> {
  await getModel(onStatus);
}

export function isWhisperModelDownloaded(): boolean {
  const model = new File(Paths.document, 'ggml-tiny.bin');
  return model.exists && model.size === MODEL_SIZE;
}

export function deleteWhisperModel(): void {
  integrity.clear();
  const model = new File(Paths.document, 'ggml-tiny.bin');
  if (model.exists) model.delete();
}

async function transcribeRecording(
  audioUri: string,
  language: SpeechLanguage,
  onStatus: (message: string) => void,
): Promise<string> {
  const modelLanguage = whisperLanguage(language);
  const model = await getModel(onStatus);
  onStatus(t("Loading model into memory…"));
  let context;
  try {
    context = await initWhisper({ filePath: model.uri, useGpu: false });
  } catch (error) {
    console.error('Model initialization failed:', error);
    throw new Error(t("Couldn’t start the speech recognition model."));
  }
  try {
    onStatus(t("Transcribing recording…"));
    const { result } = await context.transcribe(audioUri, { language: modelLanguage, translate: false }).promise.catch((error) => {
      console.error('Transcription failed:', error);
      throw new Error(t("Couldn’t transcribe the recording. Try recording the word again."));
    });
    return result.trim();
  } finally {
    await context.release();
  }
}

export const whisperEngine: SpeechEngine = {
  getCapabilities: () => ({ supportedLanguages: whisperTinyMultilingual.supportedLanguages, liveTranscription: true }),
  transcribe: transcribeRecording,
  async startLive(language, onText, onError, onStatus) {
    const modelLanguage = whisperLanguage(language);
    const model = await getModel(onStatus);
    onStatus(t("Loading model into memory…"));
    const context = await initWhisper({ filePath: model.uri, useGpu: false });
    const transcriber = new LiveTranscriber(async (audio) => {
      const { result } = await context.transcribeData(audio, { language: modelLanguage, translate: false }).promise;
      return result;
    }, onText, onError);
    let closing: Promise<void> | null = null;
    return {
      pushAudio: (audio) => transcriber.pushAudio(audio),
      close: () => {
        if (!closing) closing = (async () => { try { await transcriber.close(); } finally { await context.release(); } })();
        return closing;
      },
    };
  },
};
