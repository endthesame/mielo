import { iosNativeEngine } from './ios-native-engine';
import { whisperEngine } from './whisper-engine';

export const speechEngines = {
  ios_native: iosNativeEngine,
  whisper: whisperEngine,
};
