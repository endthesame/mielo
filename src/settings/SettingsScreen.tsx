import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { deleteWhisperModel, isWhisperModelDownloaded, prepareWhisperModel } from '../speech/whisper-engine';
import { Host, Switch } from '@expo/ui';
import KoreanDownloadSettings from '../korean-examples/download-settings';
import { colors, fontSize, radius, spacing } from '../theme';
import Button from '../components/Button';
import { getVoiceEnabled, setVoiceEnabled } from './settings-repository';


export default function SettingsScreen({ onBusyChange, onOpenDebug }: { onBusyChange: (busy: boolean) => void; onOpenDebug: () => void }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [koreanBusy, setKoreanBusy] = useState(false);
  const blocked = busy || koreanBusy;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getVoiceEnabled().then((value) => { if (active) setEnabled(value); }).catch((err) => { console.error(err); if (active) setError('Не удалось загрузить настройки. Откройте экран ещё раз.'); });
    setDownloaded(isWhisperModelDownloaded());
    return () => { active = false; };
  }, []);
  async function changeVoice(value: boolean) {
    setBusy(true); onBusyChange(true);
    setError('');
    try { await setVoiceEnabled(value); setEnabled(value); setMessage(''); }
    catch (err) { console.error(err); setError('Не удалось сохранить настройку. Попробуйте ещё раз.'); }
    finally { setBusy(false); onBusyChange(false); }
  }
  async function loadModel() {
    setBusy(true); onBusyChange(true);
    setError('');
    try { await prepareWhisperModel(setMessage); setDownloaded(true); setMessage('Модель готова.'); }
    catch (err) { console.error(err); setMessage(''); setError('Не удалось подготовить модель. Проверьте подключение и повторите попытку.'); }
    finally { setBusy(false); onBusyChange(false); }
  }
  function confirmDelete() {
    Alert.alert('Удалить модель?', 'Для голосового распознавания её потребуется загрузить снова.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: () => {
        setError('');
        try { deleteWhisperModel(); setDownloaded(false); setMessage('Модель удалена.'); }
        catch (err) { console.error(err); setError('Не удалось удалить модель.'); }
      } },
    ]);
  }
  return <View style={styles.container}>
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={2}>Голосовые ответы</Text>
      <View style={styles.card}>
        <Host matchContents={{ vertical: true }} seedColor={colors.primary} colorScheme="light">
          <Switch label="Отвечать голосом" value={enabled ?? false} onValueChange={changeVoice} disabled={blocked || enabled === null} />
        </Host>
        <Text style={styles.caption}>Распознавание работает на устройстве после загрузки модели.</Text>
        <View style={styles.model}>
          <Text style={styles.label}>Модель Whisper</Text>
          <Text style={styles.caption}>{downloaded ? 'Загружена · около 75 МБ' : 'Не загружена · около 75 МБ'}</Text>
          <View style={styles.actions}>
            <Button title={downloaded ? 'Проверить' : 'Скачать модель'} variant="text" disabled={blocked} busy={busy} onPress={loadModel} />
            {downloaded && <Button title="Удалить модель" variant="destructive" disabled={blocked} onPress={confirmDelete} />}
          </View>
          {message ? <Text style={styles.caption} accessibilityLiveRegion="polite">{message}</Text> : null}
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </View>
      </View>
    </View>
    {process.env.EXPO_OS === 'ios' && <KoreanDownloadSettings disabled={blocked}
      onBusyChange={(value) => { setKoreanBusy(value); onBusyChange(value); }} />}
    {__DEV__ && <Button title="Проверка распознавания" variant="text" align="start" onPress={onOpenDebug} disabled={blocked} />}
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.screen },
  section: { gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.surface, gap: spacing.xs },
  model: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
