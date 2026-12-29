import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import KoreanDownloadSettings from '../korean-examples/download-settings';
import { readSpeechSettings, saveSpeechSetting } from '../speech/speech-settings';
import { deleteWhisperModel, getWhisperModelInfo, whisperDownloadSize } from '../speech/whisper-engine';
import { downloadSizeLabel, installedSizeLabel } from '../utils/download-size';
import TinyDownloads from './TinyDownloads';
import { tinyAvailable } from '../speech/tinyasr/engine';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles as styles } from './settings-styles';
import { useWhisperModel } from './use-whisper-model';

export default function DownloadSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const whisper = useWhisperModel(onBusyChange);
  const [model, setModel] = useState(getWhisperModelInfo);
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState(false);
  const blocked = busy || whisper.working;
  function changeBusy(value: boolean) {
    setBusy(value);
    onBusyChange(value);
  }

  async function prepare() {
    setError(false);
    setDeleted(false);
    await whisper.prepare();
    setModel(getWhisperModelInfo());
  }

  function confirmDelete() {
    Alert.alert(t('Delete model?'), t('You can download the Whisper model again at any time.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: async () => {
        setError(false);
        whisper.clear();
        changeBusy(true);
        try {
          if (process.env.EXPO_OS === 'ios' && (await readSpeechSettings()).engine === 'whisper') {
            await saveSpeechSetting('engine', 'ios_native');
          }
          deleteWhisperModel();
          setModel(null);
          setDeleted(true);
        } catch { setError(true); }
        finally { changeBusy(false); }
      } },
    ]);
  }

  return <>
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">{t('Whisper model')}</Text>
      <View style={styles.card}>
        {model && !model.complete && !whisper.working &&
          <Text style={styles.error}>{t('The model is incomplete. Download it again.')}</Text>}
        <Text style={styles.caption}>{model?.complete
          ? installedSizeLabel(whisperDownloadSize)
          : whisperDownloadSize ? downloadSizeLabel(whisperDownloadSize) : t('Model download is unavailable in this build.')}</Text>
        <View style={styles.actions}>
          <SettingsAction title={model?.complete ? t('Verify') : t('Download model')} busy={whisper.working}
            disabled={blocked || (!model?.complete && !whisperDownloadSize)} onPress={prepare} />
          {whisper.working && !model?.complete && <SettingsAction title={t('Cancel')} onPress={whisper.cancel} />}
          {model && <SettingsAction title={t('Delete model')} variant="destructive" disabled={blocked} onPress={confirmDelete} />}
        </View>
        {(deleted || !!whisper.message) && <Text style={styles.caption} accessibilityLiveRegion="polite">{deleted ? t('Model deleted.') : whisper.message}</Text>}
        {(error || !!whisper.error) && <Text style={styles.error} accessibilityRole="alert">{error ? t('Couldn’t delete the model.') : whisper.error}</Text>}
      </View>
    </View>
    {tinyAvailable && <TinyDownloads disabled={blocked} onBusyChange={changeBusy} />}
    {process.env.EXPO_OS === 'ios' && <KoreanDownloadSettings disabled={blocked} onBusyChange={changeBusy} />}
  </>;
}
