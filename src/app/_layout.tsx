import { observeWidgets } from '../widgets/publisher';
import { useTranslation } from '../i18n/use-translation';
import { Platform } from 'react-native';
import { Stack } from 'expo-router/stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { colors } from '../theme';
import { useEffect, useState } from 'react';
import * as SplashScreen from 'expo-splash-screen';
import { useLocales } from 'expo-localization';
import { deviceLanguage, getLanguagePreference, updateLanguage } from '../i18n/messages';
import { StudyDraftsProvider } from '../study/study-drafts';
import { readLanguagePreference } from '../settings/settings-repository';

void SplashScreen.preventAutoHideAsync().catch((error) => console.warn('Не удалось удержать заставку:', error));

export default function RootLayout() {
  const t = useTranslation();
  const locales = useLocales();
  useEffect(() => {
    updateLanguage(getLanguagePreference(), deviceLanguage(locales.map((locale) => locale.languageTag)));
  }, [locales]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    readLanguagePreference()
      .then((preference) => { if (active) updateLanguage(preference); })
      .catch((error) => console.warn('Could not restore the interface language:', error))
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  useEffect(observeWidgets, []);
  if (!ready) return null;
  return <StudyDraftsProvider><GestureHandlerRootView style={{ flex: 1 }} onLayout={() => { void SplashScreen.hideAsync().catch((error) => console.warn('Не удалось скрыть заставку:', error)); }}><Stack screenOptions={{
    headerTintColor: colors.primaryDark, headerTitleStyle: { color: colors.text },
    headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: colors.background },
  }}>
    <Stack.Screen name="index" options={{ title: t("My decks"), headerShown: false }} />
    <Stack.Screen name="decks/index" options={{ title: t("My decks"), headerShown: false }} />
    <Stack.Screen name="decks/[id]/index" options={{ title: t("Deck") }} />
    <Stack.Screen name="decks/[id]/review" options={{ title: t("Review") }} />
    <Stack.Screen name="decks/[id]/quiz" options={{ title: t("Multiple choice") }} />
    <Stack.Screen name="decks/[id]/cloze" options={{ title: t("Fill in the blank") }} />
    <Stack.Screen name="decks/[id]/examples" options={{
      title: t("Find examples"),
      ...(Platform.OS === 'ios' && {
        presentation: 'formSheet' as const, sheetAllowedDetents: [0.47, 1], sheetGrabberVisible: true,
      }),
    }} />
    <Stack.Screen name="folders/[id]/index" options={{ title: t("Folder") }} />
    <Stack.Screen name="study/[id]/index" options={{ title: t("Study together") }} />
    <Stack.Screen name="study/[id]/session" options={{ title: t("Study together") }} />
    <Stack.Screen name="settings/index" options={{ title: t("Settings") }} />
    <Stack.Screen name="settings/widgets" options={{ title: t("Widgets") }} />
    <Stack.Screen name="word" options={{ headerShown: false, presentation: 'formSheet',
      sheetAllowedDetents: [0.55, 1], sheetGrabberVisible: true }} />
    <Stack.Screen name="settings/general" options={{ title: t("General") }} />
    <Stack.Screen name="settings/study" options={{ title: t("Learning") }} />
    <Stack.Screen name="settings/voice" options={{ title: t("Voice and pronunciation") }} />
    <Stack.Screen name="settings/ai" options={{ title: t("Artificial intelligence") }} />
    <Stack.Screen name="settings/downloads" options={{ title: t("Downloads") }} />
    <Stack.Screen name="debug/ocr" options={{ title: t("Test Korean text recognition") }} />
    <Stack.Screen name="debug/speech" options={{ title: t("Debug") }} />
    <Stack.Screen name="debug/translation" options={{ title: t("Test system translation") }} />
  </Stack></GestureHandlerRootView></StudyDraftsProvider>;
}
