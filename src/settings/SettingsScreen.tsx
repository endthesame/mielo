import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { deleteWhisperModel, isWhisperModelDownloaded, prepareWhisperModel } from '../speech/whisper-engine';
import { Host, Picker, Switch } from '@expo/ui';
import { defaultSpeechSettings, readSpeechSettings, saveSpeechSetting, type SpeechSettings } from '../speech/speech-settings';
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
  const [speech, setSpeech] = useState(defaultSpeechSettings);
  const [downloaded, setDownloaded] = useState(false);
  const download = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [koreanBusy, setKoreanBusy] = useState(false);
  const blocked = busy || koreanBusy || languageBusy;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getVoiceEnabled().then((value) => { if (active) setEnabled(value); }).catch((err) => { console.error(err); if (active) setError(t("Couldn’t load settings. Open this screen again.")); });
    readSpeechSettings().then((settings) => { if (active) setSpeech(settings); }).catch(console.warn);
    setDownloaded(isWhisperModelDownloaded());
    return () => { active = false; download.current?.abort(); };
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
  async function changeSpeech<K extends keyof SpeechSettings>(field: K, value: SpeechSettings[K]) {
    setBusy(true); onBusyChange(true); setError(''); setMessage('');
    try {
      await saveSpeechSetting(field, value);
      setSpeech((current) => ({ ...current, [field]: value }));
    } catch { setError(t("Couldn’t save the setting. Try again.")); }
    finally { setBusy(false); onBusyChange(false); }
  }
  async function loadModel(selectWhisper = false) {
    if (download.current) return;
    const controller = new AbortController();
    download.current = controller;
    setDownloading(!downloaded);
    setBusy(true); onBusyChange(true); setError('');
    try {
      await prepareWhisperModel(setMessage, controller.signal);
      if (controller.signal.aborted) return;
      setDownloaded(true);
      if (selectWhisper) {
        await saveSpeechSetting('engine', 'whisper');
        setSpeech((current) => ({ ...current, engine: 'whisper' }));
      }
      setMessage(t("Model ready."));
    } catch (error) {
      setMessage('');
      if (!controller.signal.aborted) {
        console.warn('Could not prepare Whisper:', error);
        setError(t("Couldn’t prepare the model. Check your connection and try again."));
      }
    } finally {
      download.current = null;
      setDownloading(false);
      setBusy(false); onBusyChange(false);
    }
  }

  function selectEngine(value: unknown) {
    if (value === speech.engine || (value !== 'ios_native' && value !== 'whisper')) return;
    if (value === 'whisper' && !downloaded) {
      Alert.alert(t("Download Whisper?"), t("Whisper needs an internet connection to download its offline model."), [
        { text: t("Cancel"), style: 'cancel' },
        { text: t("Download model"), onPress: () => { void loadModel(true); } },
      ]);
    } else { void changeSpeech('engine', value); }
  }
  function confirmDelete() {
    Alert.alert(t("Delete model?"), t("You can download the Whisper model again at any time."), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: async () => {
        setError(''); setBusy(true); onBusyChange(true);
        try {
          if (process.env.EXPO_OS === 'ios' && speech.engine === 'whisper') {
            await saveSpeechSetting('engine', 'ios_native');
            setSpeech((current) => ({ ...current, engine: 'ios_native' }));
          }
          deleteWhisperModel(); setDownloaded(false); setMessage(t("Model deleted."));
        }
        catch (err) { console.error(err); setError(t("Couldn’t delete the model.")); }
        finally { setBusy(false); onBusyChange(false); }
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
        {process.env.EXPO_OS === 'ios' && <>
          <Text style={styles.label}>{t("Recognition engine")}</Text>
          <Host matchContents={{ vertical: true }} colorScheme="light">
            <Picker selectedValue={speech.engine} enabled={!blocked} accessibilityLabel={t("Recognition engine")}
              onValueChange={selectEngine}>
              <Picker.Item value="ios_native" label={t("Apple (offline)")} />
              <Picker.Item value="whisper" label="Whisper" />
            </Picker>
          </Host>
        </>}
        <Text style={styles.caption}>{speech.engine === 'ios_native'
          ? t("Uses Apple recognition when available for the card’s language. An installed Whisper model can serve as a fallback.")
          : t("Speech recognition runs on your device after the model downloads.")}</Text>
        <Host matchContents={{ vertical: true }} seedColor={colors.primary} colorScheme="light">
          <Switch label={t("Stop after a pause")} value={speech.autoStop} disabled={blocked}
            onValueChange={(value) => void changeSpeech('autoStop', value)} />
        </Host>
        <Host matchContents={{ vertical: true }} seedColor={colors.primary} colorScheme="light">
          <Switch label={t("Use deck vocabulary as hints")} value={speech.useHints} disabled={blocked}
            onValueChange={(value) => void changeSpeech('useHints', value)} />
        </Host>
        <View style={styles.model}>
          <Text style={styles.label}>{t("Whisper model")}</Text>
          <Text style={styles.caption}>{downloaded ? t("Downloaded") : t("Not downloaded")}</Text>
          <View style={styles.actions}>
            <SettingsAction title={downloaded ? t("Verify") : t("Download model")} disabled={blocked} busy={busy} onPress={() => void loadModel()} />
            {downloading && <SettingsAction title={t("Cancel")} onPress={() => download.current?.abort()} />}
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
