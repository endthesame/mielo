import { requireOptionalNativeModule, type NativeModule } from 'expo';
import { Buffer } from 'buffer';
import { randomUUID } from 'expo-crypto';
import { t } from '../i18n/messages';
import type { SpeechEngine, SpeechRequest, SpeechResult } from './speech-engine';

type Update = SpeechResult & { id: string; final: boolean; failed: boolean };
type Events = { recognition: (event: Update) => void };

declare class NativeSpeech extends NativeModule<Events> {
  availability(language: string): ReturnType<SpeechEngine['checkAvailability']>;
  installLanguage(language: string): Promise<void>;
  authorize(): Promise<boolean>;
  start(id: string, language: string, hints: readonly string[], audioUri: string | null): Promise<void>;
  pushAudio(id: string, samples: string): Promise<void>;
  finish(id: string): Promise<void>;
  cancel(id: string): Promise<void>;
}

const native = requireOptionalNativeModule<NativeSpeech>('MieloSpeech');
export const appleSpeechAvailable = !!native;

async function begin(request: SpeechRequest, uri: string | null, onText?: (text: string) => void) {
  if (!native) throw new Error(t("Apple speech recognition is unavailable for this language."));
  const module = native;
  if (!await module.authorize()) throw new Error(t("Allow speech recognition in your device settings."));

  if (request.signal?.aborted) throw new Error('Recognition cancelled');
  const id = randomUUID();
  let resolve!: (value: SpeechResult) => void;
  let reject!: (error: Error) => void;
  const result = new Promise<SpeechResult>((done, fail) => { resolve = done; reject = fail; });
  void result.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const subscription = module.addListener('recognition', (event) => {
    if (event.id !== id) return;
    if (event.failed) {
      reject(new Error(t("Apple speech recognition couldn’t finish. Try again or type your answer.")));
      return;
    }
    if (event.final) resolve({ candidates: event.candidates.filter((candidate) => candidate.trim()) });
    if (event.candidates[0]) onText?.(event.candidates[0]);
  });
  const cleanUp = () => { clearTimeout(timer); subscription.remove(); };
  void result.then(cleanUp, cleanUp);
  const close = async () => {
    resolve({ candidates: [] });
    cleanUp();
    await module.cancel(id);
  };
  const wait = () => {
    // The recognizer can stop delivering events on an interruption.
    timer = setTimeout(() => {
      reject(new Error(t("Speech recognition took too long. Try again.")));
      void close().catch(console.warn);
    }, 10000);
    return result.finally(() => clearTimeout(timer));
  };
  const abort = () => { void close().catch(console.warn); };
  request.signal?.addEventListener('abort', abort, { once: true });
  try { await module.start(id, request.language, request.hints, uri); }
  catch (error) { await close(); throw error; }
  finally { request.signal?.removeEventListener('abort', abort); }
  return { id, module, result, wait, close };
}

export const iosNativeEngine: SpeechEngine = {
  checkAvailability: async (language) => native ? native.availability(language) : 'unavailable',
  async installLanguage(language) {
    if (!native) throw new Error(t("Apple speech recognition is unavailable for this language."));
    await native.installLanguage(language);
  },
  async transcribe(uri, request) {
    const attempt = await begin(request, uri);
    const abort = () => { void attempt.close().catch(console.warn); };
    request.signal?.addEventListener('abort', abort, { once: true });
    try { return request.signal?.aborted ? { candidates: [] } : await attempt.wait(); }
    finally {
      request.signal?.removeEventListener('abort', abort);
      await attempt.close();
    }
  },
  async startLive(request, onText, onError) {
    // Both Apple recognizers send the full transcript so far.
    const attempt = await begin(request, null, (text) => onText({ text, segment: 0 }));
    void attempt.result.catch(onError);
    let pushing = Promise.resolve();
    let closed = false;
    return {
      pushAudio(data) {
        const encoded = Buffer.from(data).toString('base64');
        pushing = pushing.then(() => closed ? undefined : attempt.module.pushAudio(attempt.id, encoded));
        void pushing.catch(onError);
      },
      async finish() {
        await pushing;
        await attempt.module.finish(attempt.id);
        return attempt.wait();
      },
      async close() {
        closed = true;
        await attempt.close();
      },
    };
  },
};
