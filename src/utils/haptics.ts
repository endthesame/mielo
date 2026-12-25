import { NotificationFeedbackType, notificationAsync } from 'expo-haptics';
import { AppState, Platform } from 'react-native';
import { getHapticsEnabled } from '../settings/settings-repository';

export async function playSuccessHaptic() {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  try {
    if (!await getHapticsEnabled() || AppState.currentState !== 'active') return;
    await notificationAsync(NotificationFeedbackType.Success);
  } catch {
    // The animation and result remain available if the native haptics engine is unavailable.
  }
}
