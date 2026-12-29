import { useCallback, useState } from 'react';
import { Alert, Text, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useTranslation } from '../i18n/use-translation';
import { readSpeechSettings, saveSpeechSetting, type SpeechSettings } from '../speech/speech-settings';
import { getWhisperModelInfo, whisperDownloadSize } from '../speech/whisper-engine';
import { tinyAvailable } from '../speech/tinyasr/engine';
import { downloadSizeLabel } from '../utils/download-size';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import SettingsPicker from './SettingsPicker';
import SettingsToggle from './SettingsToggle';
import { getVoiceEnabled, setVoiceEnabled } from './settings-repository';
import { settingsStyles as styles } from './settings-styles';
import { useWhisperModel } from './use-whisper-model';

export default function VoiceSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const router = useRouter();
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const [enabled, setEnabled] = useState<boolean>();
  const [speech, setSpeech] = useState<SpeechSettings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const whisper = useWhisperModel(onBusyChange);
  const blocked = busy || whisper.working;

  // Deleting Whisper in Downloads may have switched the active engine to Apple.
  useFocusEffect(useCallback(() => {
    let active = true;
    Promise.all([getVoiceEnabled(), readSpeechSettings()]).then(([voice, settings]) => {
      if (active) { setEnabled(voice); setSpeech(settings); }
    }).catch(() => { if (active) setError(t('Couldn’t load settings. Open this screen again.')); });
    return () => { active = false; };
  }, [t]));

  async function save(change: () => Promise<void>) {
    if (blocked) return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    whisper.clear();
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

  function selectEngine(value: string) {
    if (value === speech?.engine || (value !== 'ios_native' && value !== 'whisper' && value !== 'tinyasr')) return;
    if (value !== 'whisper' || getWhisperModelInfo()?.complete) {
      void changeSpeech('engine', value);
      return;
    }
    if (!whisperDownloadSize) {
      Alert.alert(t('Model download is unavailable in this build.'));
      return;
    }
    Alert.alert(t('Download Whisper?'), t('Whisper needs an internet connection to download its offline model.') + '\n' + downloadSizeLabel(whisperDownloadSize), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Download model'), onPress: async () => {
        setError('');
        if (await whisper.prepare()) await changeSpeech('engine', 'whisper');
      } },
    ]);
  }

  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">{t('Voice answers')}</Text>
    <View style={styles.card}>
      <SettingsToggle label={t('Answer by voice')} value={enabled ?? false} disabled={blocked || enabled === undefined}
        stacked={largeText} onValueChange={value => void save(async () => { await setVoiceEnabled(value); setEnabled(value); })} />
      {speech && <>
        {process.env.EXPO_OS === 'ios' && <>
          <Text style={styles.label}>{t('Recognition engine')}</Text>
          <SettingsPicker label={t('Recognition engine')} value={speech.engine} expanded={largeText}
            disabled={blocked} onChange={selectEngine} options={[
              { value: 'ios_native', label: t('Apple (offline)') }, { value: 'whisper', label: 'Whisper' },
              ...(tinyAvailable ? [{ value: 'tinyasr', label: 'TinyASR' }] : []),
            ]} />
        </>}
        <Text style={styles.caption}>{speech.engine === 'ios_native'
          ? t('Uses Apple recognition when available for the card’s language. An installed Whisper model can serve as a fallback.')
          : speech.engine === 'tinyasr' ? t('Download language packs in Downloads or tap the microphone during a review.')
          : t('Speech recognition runs on your device after the model downloads.')}</Text>
        {!!whisper.message && <Text style={styles.caption} accessibilityLiveRegion="polite">{whisper.message}</Text>}
        {whisper.working && <SettingsAction title={t('Cancel')} onPress={whisper.cancel} />}
        <SettingsToggle label={t('Stop after a pause')} value={speech.autoStop} disabled={blocked} stacked={largeText}
          onValueChange={value => void changeSpeech('autoStop', value)} />
        <SettingsToggle label={t('Use deck vocabulary as hints')} value={speech.useHints} disabled={blocked} stacked={largeText}
          onValueChange={value => void changeSpeech('useHints', value)} />
      </>}
      {!!(error || whisper.error) && <Text style={styles.error} accessibilityRole="alert">{error || whisper.error}</Text>}
    </View>
    <SettingsAction title={t('Manage speech models')} disabled={blocked} onPress={() => router.push('/settings/downloads')} />
  </View>;
}
