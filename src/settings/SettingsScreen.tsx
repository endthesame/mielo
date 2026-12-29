import { dailyLimits, parseLimit, type DailyLimit } from '../review/study-load';
import AiSettings from './AiSettings';
import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { downloadSizeLabel } from '../utils/download-size';
import { deleteWhisperModel, getWhisperModelInfo, prepareWhisperModel, whisperDownloadSize } from '../speech/whisper-engine';
import SelectField from '../components/SelectField';
import { useLocales } from 'expo-localization';
import { defaultSpeechSettings, readSpeechSettings, saveSpeechSetting, type SpeechSettings } from '../speech/speech-settings';
import KoreanDownloadSettings from '../korean-examples/download-settings';
import { colors, fontSize, radius, spacing } from '../theme';
import SettingsToggle from './SettingsToggle';
import { settingsStyles } from './settings-styles';
import SettingsAction from './SettingsAction';
import { readDailyLimit, saveDailyLimit, getHapticsEnabled, getVoiceEnabled, readTranslationLanguagePreference, saveLanguagePreference, saveTranslationLanguagePreference, setHapticsEnabled, setVoiceEnabled } from './settings-repository';
import { getLanguagePreference, interfaceLanguages, parsePreference, subscribeLanguage, type LanguagePreference } from '../i18n/messages';
import { useInterfaceLanguage } from '../i18n/use-translation';
import LanguagePicker from '../languages/LanguagePicker';
import { resolveTranslationLanguage, translationLanguageName } from '../languages/translation-preference';

export default function SettingsScreen({ onBusyChange, onOpenDebug }: { onBusyChange: (busy: boolean) => void; onOpenDebug: (screen: '/debug/speech' | '/debug/ocr' | '/debug/translation') => void }) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const systemLanguage = resolveTranslationLanguage('system', useLocales()[0]?.languageTag);
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const preference = useSyncExternalStore(subscribeLanguage, getLanguagePreference, getLanguagePreference);
  const changingLanguage = useRef(false);
  const changingHaptics = useRef(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [languageError, setLanguageError] = useState(false);
  const [translationPreference, setTranslationPreference] = useState<string>();
  const [translationError, setTranslationError] = useState(false);
  const [haptics, setHaptics] = useState<boolean | null>(null);
  const [hapticsError, setHapticsError] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [speech, setSpeech] = useState(defaultSpeechSettings);
  const [model, setModel] = useState(getWhisperModelInfo);
  const downloaded = model?.complete ?? false;
  const download = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [koreanBusy, setKoreanBusy] = useState(false);
  const [limit, setLimit] = useState<DailyLimit>();
  const [limitBusy, setLimitBusy] = useState(false);
  const [limitError, setLimitError] = useState(false);
  async function changeLimit(value: string) {
    if (blocked) return;
    const next = parseLimit(value);
    setLimitBusy(true);
    onBusyChange(true);
    setLimitError(false);
    try {
      await saveDailyLimit(next);
      setLimit(next);
    } catch { setLimitError(true); }
    finally { setLimitBusy(false); onBusyChange(false); }
  }
  const blocked = limitBusy || busy || koreanBusy || languageBusy;
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    readDailyLimit().then(value => { if (active) setLimit(value); })
      .catch(() => { if (active) setLimitError(true); });
    getVoiceEnabled().then((value) => { if (active) setEnabled(value); }).catch((err) => { console.error(err); if (active) setError(t("Couldn’t load settings. Open this screen again.")); });
    getHapticsEnabled().then((value) => { if (active) setHaptics(value); }).catch(() => {
      if (active) setHapticsError(true);
    });
    readSpeechSettings().then((settings) => { if (active) setSpeech(settings); }).catch(console.warn);
    readTranslationLanguagePreference().then(value => {
      if (active) setTranslationPreference(value);
    }).catch(() => { if (active) setTranslationError(true); });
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
  async function changeTranslationLanguage(value: string) {
    if (blocked || changingLanguage.current || value === translationPreference) return;
    changingLanguage.current = true;
    setLanguageBusy(true);
    onBusyChange(true);
    setTranslationError(false);
    try {
      await saveTranslationLanguagePreference(value);
      setTranslationPreference(value);
    } catch { setTranslationError(true); }
    finally {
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
      setModel(getWhisperModelInfo());
      download.current = null;
      setDownloading(false);
      setBusy(false); onBusyChange(false);
    }
  }

  function selectEngine(value: unknown) {
    if (value === speech.engine || (value !== 'ios_native' && value !== 'whisper')) return;
    if (value === 'whisper' && !downloaded) {
      if (!whisperDownloadSize) {
        Alert.alert(t("Model download is unavailable in this build."));
        return;
      }
      Alert.alert(t("Download Whisper?"), t("Whisper needs an internet connection to download its offline model.") + '\n' + downloadSizeLabel(whisperDownloadSize), [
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
          deleteWhisperModel(); setModel(null); setMessage(t("Model deleted."));
        }
        catch (err) { console.error(err); setError(t("Couldn’t delete the model.")); }
        finally { setBusy(false); onBusyChange(false); }
      } },
    ]);
  }
  const languageOptions = [
    { value: 'system', label: t('Use device language') },
    ...Object.entries(interfaceLanguages).map(([value, language]) => ({ value, label: language.name })),
  ];
  const engineOptions = [
    { value: 'ios_native', label: t("Apple (offline)") },
    { value: 'whisper', label: 'Whisper' },
  ];

  return <View style={settingsStyles.container}>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('App language')}</Text>
      <View style={settingsStyles.card}>
        <SettingsPicker label={t('App language')} value={preference} options={languageOptions}
          expanded={largeText} disabled={blocked} onChange={(value) => { void changeLanguage(parsePreference(value)); }} />
        {languageError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t save the language. Try again.')}</Text>}
      </View>
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('Translation language')}</Text>
      <View style={settingsStyles.card}>
        <LanguagePicker value={translationPreference ?? ''}
          systemLabel={systemLanguage ? t('Device language ({language})', { language: translationLanguageName(systemLanguage, locale) }) : t('Use device language')}
          disabled={blocked || (translationPreference === undefined && !translationError)}
          onChange={value => { void changeTranslationLanguage(value); }} />
        <Text style={settingsStyles.caption}>{t('Default for new decks. You can change the language for each deck.')}</Text>
        {translationError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t load or save the translation language. Choose it again.')}</Text>}
      </View>
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('New cards per day')}</Text>
      <View style={settingsStyles.card}>
        <SettingsPicker label={t('New cards per day')} value={String(limit ?? '')}
          options={dailyLimits.map(value => ({ value: String(value), label: value === 'unlimited' ? t('Unlimited') : String(value) }))}
          expanded={largeText} disabled={blocked || (limit === undefined && !limitError)} onChange={changeLimit} />
        <Text style={settingsStyles.caption}>{t('Shared across all decks. Reviews are always available.')}</Text>
        {limitError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t load or save the daily limit.')}</Text>}
      </View>
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('AI')}</Text>
      <View style={settingsStyles.card}><AiSettings disabled={blocked} /></View>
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
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header" maxFontSizeMultiplier={2}>{t("Voice answers")}</Text>
      <View style={settingsStyles.card}>
        <SettingsToggle label={t("Answer by voice")} value={enabled ?? false} onValueChange={changeVoice}
          disabled={blocked || enabled === null} stacked={largeText} />
        {process.env.EXPO_OS === 'ios' && <>
          <Text style={settingsStyles.label}>{t("Recognition engine")}</Text>
          <SettingsPicker label={t("Recognition engine")} value={speech.engine} options={engineOptions}
            expanded={largeText} disabled={blocked} onChange={selectEngine} />
        </>}
        <Text style={settingsStyles.caption}>{speech.engine === 'ios_native'
          ? t("Uses Apple recognition when available for the card’s language. An installed Whisper model can serve as a fallback.")
          : t("Speech recognition runs on your device after the model downloads.")}</Text>
        <SettingsToggle label={t("Stop after a pause")} value={speech.autoStop} disabled={blocked} stacked={largeText}
          onValueChange={(value) => void changeSpeech('autoStop', value)} />
        <SettingsToggle label={t("Use deck vocabulary as hints")} value={speech.useHints} disabled={blocked} stacked={largeText}
          onValueChange={(value) => void changeSpeech('useHints', value)} />
        <View style={styles.model}>
          <Text style={settingsStyles.label}>{t("Whisper model")}</Text>
          {model && !downloaded && !downloading &&
            <Text style={settingsStyles.error}>{t("The model is incomplete. Download it again.")}</Text>}
          <Text style={settingsStyles.caption}>{whisperDownloadSize ? downloadSizeLabel(whisperDownloadSize)
            : downloaded ? t("Installed") : t("Model download is unavailable in this build.")}</Text>
          <View style={settingsStyles.actions}>
            <SettingsAction title={downloaded ? t("Verify") : t("Download model")} disabled={blocked || (!downloaded && !whisperDownloadSize)} busy={busy} onPress={() => void loadModel()} />
            {downloading && <SettingsAction title={t("Cancel")} onPress={() => download.current?.abort()} />}
            {model && <SettingsAction title={t("Delete model")} variant="destructive" disabled={blocked} onPress={confirmDelete} />}
          </View>
          {message ? <Text style={settingsStyles.caption} accessibilityLiveRegion="polite">{message}</Text> : null}
          {error ? <Text style={settingsStyles.error} accessibilityRole="alert">{error}</Text> : null}
        </View>
      </View>
    </View>
    {process.env.EXPO_OS === 'ios' && <KoreanDownloadSettings disabled={blocked}
      onBusyChange={(value) => { setKoreanBusy(value); onBusyChange(value); }} />}
    {__DEV__ && <SettingsAction title={t("Test speech recognition")} onPress={() => onOpenDebug('/debug/speech')} disabled={blocked} />}
    {__DEV__ && <SettingsAction title={t("Test Korean OCR")} onPress={() => onOpenDebug('/debug/ocr')} disabled={blocked} />}
    {__DEV__ && process.env.EXPO_OS === 'ios' && <SettingsAction title={t("Test Apple Translation")} onPress={() => onOpenDebug('/debug/translation')} disabled={blocked} />}
  </View>;
}
function SettingsPicker({ label, value, options, expanded, disabled, onChange }: {
  label: string; value: string; options: { value: string; label: string }[];
  expanded: boolean; disabled: boolean; onChange: (value: string) => void;
}) {
  if (!expanded) return <SelectField label={label} value={value} options={options} disabled={disabled} onChange={onChange} inset />;

  return <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
    {options.map((option) => {
      const selected = value === option.value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
        disabled={disabled} onPress={() => onChange(option.value)}
        style={({ pressed }) => [styles.choice, selected && styles.selectedChoice, pressed && styles.pressed, disabled && styles.disabled]}>
        <View style={[styles.radio, selected && styles.selectedRadio]} />
        <Text style={styles.choiceText}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  choices: { backgroundColor: colors.surface, borderRadius: radius.button, padding: spacing.xxs },
  choice: { flexDirection: 'row', minHeight: 44, alignItems: 'center', padding: spacing.xs, gap: spacing.xs, borderRadius: radius.input },
  selectedChoice: { backgroundColor: colors.primarySoft },
  choiceText: { flex: 1, color: colors.text, fontSize: fontSize.body },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.muted },
  selectedRadio: { borderWidth: 5, borderColor: colors.primary },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.55 },
  model: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, marginTop: spacing.xs, gap: spacing.xs },
});
