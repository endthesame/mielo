import { useState, type ComponentType } from 'react';
import { ScrollView } from 'react-native';
import { Stack } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { settingsStyles } from './settings-styles';

export type SettingsProps = { onBusyChange: (busy: boolean) => void };

export default function SettingsPage({ content: Content }: { content: ComponentType<SettingsProps> }) {
  const [busy, setBusy] = useState(false);
  usePreventRemove(busy, () => {});
  return <>
    <Stack.Screen options={{ gestureEnabled: !busy, headerBackVisible: !busy }} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={settingsStyles.container}>
      <Content onBusyChange={setBusy} />
    </ScrollView>
  </>;
}
