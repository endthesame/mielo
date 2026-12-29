import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import SettingsPicker from './SettingsPicker';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles } from './settings-styles';
import { getLanguagePreference, interfaceLanguages, parsePreference, subscribeLanguage, type LanguagePreference } from '../i18n/messages';
import { getHapticsEnabled, saveLanguagePreference, setHapticsEnabled } from './settings-repository';
import SettingsToggle from './SettingsToggle';

export default function GeneralSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const preference = useSyncExternalStore(subscribeLanguage, getLanguagePreference, getLanguagePreference);
  const changingLanguage = useRef(false);
  const changingHaptics = useRef(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [languageError, setLanguageError] = useState(false);
  const [haptics, setHaptics] = useState<boolean | null>(null);
  const [hapticsError, setHapticsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const blocked = busy || languageBusy;
  useEffect(() => {
    let active = true;
    getHapticsEnabled().then((value) => { if (active) setHaptics(value); }).catch(() => {
      if (active) setHapticsError(true);
    });
    return () => { active = false; };
  }, []);
  async function changeLanguage(value: LanguagePreference) {
    if (changingLanguage.current || value === preference) return;
    changingLanguage.current = true;
    setLanguageBusy(true);
    onBusyChange(true);
    setLanguageError(false);
    try {
      await saveLanguagePreference(value);
    } catch (reason) {
      console.warn('Could not save interface language:', reason);
      setLanguageError(true);
    } finally {
      changingLanguage.current = false;
      setLanguageBusy(false);
      onBusyChange(false);
    }
  }

  async function changeHaptics(value: boolean) {
    if (blocked || changingHaptics.current || haptics === null) return;
    changingHaptics.current = true;
    setBusy(true); onBusyChange(true); setHapticsError(false);
    try {
      await setHapticsEnabled(value);
      setHaptics(value);
    } catch { setHapticsError(true); }
    finally {
      changingHaptics.current = false;
      setBusy(false); onBusyChange(false);
    }
  }
  const languageOptions = [
    { value: 'system', label: t('Use device language') },
    ...Object.entries(interfaceLanguages).map(([value, language]) => ({ value, label: language.name })),
  ];
  return <>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('App language')}</Text>
      <View style={settingsStyles.card}>
        <SettingsPicker label={t('App language')} value={preference} options={languageOptions}
          expanded={largeText} disabled={blocked} onChange={(value) => { void changeLanguage(parsePreference(value)); }} />
        {languageError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t save the language. Try again.')}</Text>}
      </View>
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t("Feedback")}</Text>
      <View style={settingsStyles.card}>
        <SettingsToggle label={t("Haptic feedback")} value={haptics ?? false} onValueChange={changeHaptics}
          disabled={blocked || haptics === null} stacked={largeText} />
        {hapticsError && <Text style={settingsStyles.error} accessibilityRole="alert">{t(haptics === null
          ? "Couldn’t load settings. Open this screen again." : "Couldn’t save the setting. Try again.")}</Text>}
      </View>
    </View>
  </>;
}
