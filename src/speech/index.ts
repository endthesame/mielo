import { t } from '../i18n/messages';
import { iosNativeEngine } from './ios-native-engine';
import type { SpeechEngineId } from './speech-engine';
import { tinyEngine } from './tinyasr/engine';
import { whisperEngine } from './whisper-engine';

export const speechEngines = {
  ios_native: iosNativeEngine,
  whisper: whisperEngine,
  tinyasr: tinyEngine,
};

export async function resolveSpeechEngine(id: SpeechEngineId, language: string) {
  const engine = speechEngines[id];
  const availability = await engine.checkAvailability(language);
  if (id === 'ios_native' && availability !== 'ready' &&
      await whisperEngine.checkAvailability(language) === 'ready') {
    return { engine: whisperEngine, availability: 'ready' as const };
  }
  return { engine, availability };
}

export function missingModelMessage(id: SpeechEngineId) {
  return id === 'tinyasr' ? t('Check the TinyASR pack in Downloads.')
    : t('Download the Whisper model in Mielo settings to use voice answers.');
}
