import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { deleteWhisperModel, isWhisperModelDownloaded, prepareWhisperModel } from '../speech/whisper-engine';
import { Host, Picker, Switch } from '@expo/ui';
import KoreanDownloadSettings from '../korean-examples/download-settings';
import { colors, fontSize, radius, spacing } from '../theme';
import SettingsAction from './SettingsAction';
import { getVoiceEnabled, saveLanguagePreference, setVoiceEnabled } from './settings-repository';
import { getLanguagePreference, interfaceLanguages, parsePreference, subscribeLanguage, type LanguagePreference } from '../i18n/messages';

export default function SettingsScreen({ onBusyChange, onOpenDebug }: { onBusyChange: (busy: boolean) => void; onOpenDebug: () => void }) {
  const t = useTranslation();
  const preference = useSyncExternalStore(subscribeLanguage, getLanguagePreference, getLanguagePreference);
  const changingLanguage = useRef(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [languageError, setLanguageError] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [koreanBusy, setKoreanBusy] = useState(false);
  const blocked = busy || koreanBusy || languageBusy;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getVoiceEnabled().then((value) => { if (active) setEnabled(value); }).catch((err) => { console.error(err); if (active) setError(t("Couldn’t load settings. Open this screen again.")); });
    setDownloaded(isWhisperModelDownloaded());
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
      setMessage('');
      setError('');
    } catch (reason) {
      console.warn('Could not save interface language:', reason);
      setLanguageError(true);
    } finally {
      changingLanguage.current = false;
      setLanguageBusy(false);
      onBusyChange(false);
    }
  }

  async function changeVoice(value: boolean) {
    setBusy(true); onBusyChange(true);
    setError('');
    try { await setVoiceEnabled(value); setEnabled(value); setMessage(''); }
    catch (err) { console.error(err); setError(t("Couldn’t save the setting. Try again.")); }
    finally { setBusy(false); onBusyChange(false); }
  }
  async function loadModel() {
    setBusy(true); onBusyChange(true);
    setError('');
    try { await prepareWhisperModel(setMessage); setDownloaded(true); setMessage(t("Model ready.")); }
    catch (err) { console.error(err); setMessage(''); setError(t("Couldn’t prepare the model. Check your connection and try again.")); }
    finally { setBusy(false); onBusyChange(false); }
  }
  function confirmDelete() {
    Alert.alert(t("Delete model?"), t("Voice recognition will require another download."), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => {
        setError('');
        try { deleteWhisperModel(); setDownloaded(false); setMessage(t("Model deleted.")); }
        catch (err) { console.error(err); setError(t("Couldn’t delete the model.")); }
      } },
    ]);
  }
  return <View style={styles.container}>
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header">{t('App language')}</Text>
      <View style={styles.card}>
        <Host matchContents={{ vertical: true }} colorScheme="light">
          <Picker selectedValue={preference} enabled={!blocked} accessibilityLabel={t('App language')}
            onValueChange={(value) => { void changeLanguage(parsePreference(value)); }}>
            <Picker.Item value="system" label={t('Use device language')} />
            {Object.entries(interfaceLanguages).map(([code, language]) =>
              <Picker.Item key={code} value={code} label={language.name} />)}
          </Picker>
        </Host>
        {languageError && <Text style={styles.error} accessibilityRole="alert">{t('Couldn’t save the language. Try again.')}</Text>}
      </View>
    </View>
    <View style={styles.section}>
      <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={2}>{t("Voice answers")}</Text>
      <View style={styles.card}>
        <Host matchContents={{ vertical: true }} seedColor={colors.primary} colorScheme="light">
          <Switch label={t("Answer by voice")} value={enabled ?? false} onValueChange={changeVoice} disabled={blocked || enabled === null} />
        </Host>
        <Text style={styles.caption}>{t("Speech recognition runs on your device after the model downloads.")}</Text>
        <View style={styles.model}>
          <Text style={styles.label}>{t("Whisper model")}</Text>
          <Text style={styles.caption}>{downloaded ? t("Downloaded · about 75 MB") : t("Not downloaded · about 75 MB")}</Text>
          <View style={styles.actions}>
            <SettingsAction title={downloaded ? t("Verify") : t("Download model")} disabled={blocked} busy={busy} onPress={loadModel} />
            {downloaded && <SettingsAction title={t("Delete model")} variant="destructive" disabled={blocked} onPress={confirmDelete} />}
          </View>
          {message ? <Text style={styles.caption} accessibilityLiveRegion="polite">{message}</Text> : null}
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </View>
      </View>
    </View>
    {process.env.EXPO_OS === 'ios' && <KoreanDownloadSettings disabled={blocked}
      onBusyChange={(value) => { setKoreanBusy(value); onBusyChange(value); }} />}
    {__DEV__ && <SettingsAction title={t("Test speech recognition")} onPress={onOpenDebug} disabled={blocked} />}
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.screen },
  section: { gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.surface, gap: spacing.xs },
  model: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
