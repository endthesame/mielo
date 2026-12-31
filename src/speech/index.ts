import { t } from '../i18n/messages';
import { appleSpeechAvailable, iosNativeEngine } from './ios-native-engine';
import type { SpeechEngine, SpeechEngineId } from './speech-engine';
import { tinyAvailable, tinyEngine } from './tinyasr/engine';

export const speechEngines: Record<SpeechEngineId, SpeechEngine> = {
  ios_native: iosNativeEngine,
  tinyasr: tinyEngine,
};

export const availableEngines: readonly SpeechEngineId[] = [
  ...(appleSpeechAvailable ? ['ios_native' as const] : []),
  ...(tinyAvailable ? ['tinyasr' as const] : []),
];

export function isAvailableEngine(value: unknown): value is SpeechEngineId {
  return availableEngines.some(id => id === value);
}

export function engineLabel(id: SpeechEngineId) {
  return id === 'ios_native' ? t('System') : t('With a Mielo pack');
}
