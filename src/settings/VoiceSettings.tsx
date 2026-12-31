import { useCallback, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from '../i18n/use-translation';
import { readSpeechSettings, saveSpeechSetting, type SpeechSettings } from '../speech/speech-settings';
import { availableEngines, engineLabel, isAvailableEngine } from '../speech';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import SettingsPicker from './SettingsPicker';
import SettingsToggle from './SettingsToggle';
import { getVoiceEnabled, setVoiceEnabled } from './settings-repository';
import { settingsStyles as styles } from './settings-styles';

export default function VoiceSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const router = useRouter();
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const [enabled, setEnabled] = useState<boolean>();
  const [speech, setSpeech] = useState<SpeechSettings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getVoiceEnabled(), readSpeechSettings()]).then(([voice, settings]) => {
      if (active) { setEnabled(voice); setSpeech(settings); }
    }).catch(() => { if (active) setError(t('Couldn’t load settings. Open this screen again.')); });
    return () => { active = false; };
  }, [t]));

  async function save(change: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try { await change(); }
    catch { setError(t('Couldn’t save the setting. Try again.')); }
    finally { setBusy(false); onBusyChange(false); }
  }

  function changeSpeech<K extends keyof SpeechSettings>(field: K, value: SpeechSettings[K]) {
    return save(async () => {
      await saveSpeechSetting(field, value);
      setSpeech(current => current && { ...current, [field]: value });
    });
  }

  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">{t('Voice answers')}</Text>
    <View style={styles.card}>
      <SettingsToggle label={t('Answer by voice')} value={enabled ?? false} disabled={busy || enabled === undefined}
        stacked={largeText} onValueChange={value => void save(async () => { await setVoiceEnabled(value); setEnabled(value); })} />
      {speech && <>
        {availableEngines.length > 1 && <>
          <Text style={styles.label}>{t('Speech recognition')}</Text>
          <SettingsPicker label={t('Speech recognition')} value={speech.engine} expanded={largeText}
            disabled={busy} onChange={value => {
              if (value !== speech.engine && isAvailableEngine(value)) void changeSpeech('engine', value);
            }} options={availableEngines.map(value => ({ value, label: engineLabel(value) }))} />
        </>}
        <Text style={styles.caption}>{speech.engine === 'ios_native'
          ? t('Apple recognizes speech offline. For some languages, iOS will ask you to download a pack.')
          : t('TinyASR works offline. Get a language pack in Downloads or tap the microphone during practice.')}</Text>
        <SettingsToggle label={t('Stop after a pause')} value={speech.autoStop} disabled={busy} stacked={largeText}
          onValueChange={value => void changeSpeech('autoStop', value)} />
        <SettingsToggle label={t('Use deck vocabulary as hints')} value={speech.useHints} disabled={busy} stacked={largeText}
          onValueChange={value => void changeSpeech('useHints', value)} />
      </>}
      {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>
    <SettingsAction title={t('Manage language packs')} disabled={busy} onPress={() => router.push('/settings/downloads')} />
  </View>;
}
