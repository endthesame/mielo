import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState } from 'react';
import {
  RecordingPresets,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
} from 'expo-audio';
import { StatusBar } from 'expo-status-bar';
import { ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { tinyLanguages } from './tinyasr/models';
import { availableEngines, engineLabel, isAvailableEngine, speechEngines } from './index';
import { defaultSpeechSettings } from './speech-settings';
import type { SpeechEngineId } from './speech-engine';
import { gradeSpeech } from './grader';
import { pickSpeechHints } from './context-hints';
import SelectField from '../components/SelectField';
import Button from '../components/Button';
import { File } from 'expo-file-system';
import { languageName } from '../languages/languages';
import { colors, fontSize, radius, spacing } from '../theme';

const recordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  extension: '.wav',
  sampleRate: 16000,
  numberOfChannels: 1,
  ios: {
    ...RecordingPresets.HIGH_QUALITY.ios,
    extension: '.wav',
    outputFormat: IOSOutputFormat.LINEARPCM,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
};

export default function SpeechScreen() {
  const t = useTranslation();
  const router = useRouter();
  const [needsDownload, setNeedsDownload] = useState(false);
  const reading = useRef<Promise<unknown> | null>(null);
  const recorder = useAudioRecorder(recordingOptions);
  const player = useAudioPlayer();
  const [isRecording, setIsRecording] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [language, setLanguage] = useState('ko');
  const [transcription, setTranscription] = useState<string | null>(null);
  const [message, setMessage] = useState(t("Tap the button and say a word."));
  const [engine, setEngine] = useState<SpeechEngineId>(defaultSpeechSettings.engine);
  const [expected, setExpected] = useState('');
  const [hints, setHints] = useState('');
  const [diagnostics, setDiagnostics] = useState('');
  const actionInProgress = useRef(false);
  const recognizing = useRef<AbortController | null>(null);
  useEffect(() => {
    setNeedsDownload(false);
    setDiagnostics('');
    setTranscription(null);
    setMessage(recordingUri ? t("Your recording is ready to play.") : t("Tap the button and say a word."));
  }, [engine, language]);
  useEffect(() => () => recognizing.current?.abort(), []);
  useEffect(() => () => {
    if (!recordingUri) return;
    const cleanup = () => {
      const file = new File(recordingUri);
      if (file.exists) file.delete();
    };
    void Promise.resolve(reading.current).then(cleanup, cleanup).catch(console.warn);
  }, [recordingUri]);

  async function toggleRecording() {
    if (actionInProgress.current) return;
    actionInProgress.current = true;
    setIsBusy(true);

    try {
      if (isRecording) {
        await recorder.stop();
        setIsRecording(false);
        const uri = recorder.uri;
        setRecordingUri(uri);
        setMessage(uri ? t("Your recording is ready to play.") : t("Couldn’t save the recording."));
        return;
      }

      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        setMessage(t("Allow microphone access in your device settings."));
        return;
      }

      setNeedsDownload(false);
      player.pause();
      setRecordingUri(null);
      setTranscription(null);
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setIsRecording(true);
      setMessage(t("Recording. Say a word."));
    } catch {
      setMessage(t("Couldn’t record audio. Try again."));
    } finally {
      actionInProgress.current = false;
      setIsBusy(false);
    }
  }

  async function recognizeRecording() {
    if (!recordingUri || actionInProgress.current) return;
    actionInProgress.current = true;
    setIsBusy(true);
    setTranscription(null);
    const controller = new AbortController();
    recognizing.current = controller;
    try {
      setDiagnostics('');
      const selected = speechEngines[engine];
      const availability = await selected.checkAvailability(language);
      if (controller.signal.aborted) return;
      setNeedsDownload(availability === 'download');
      if (availability === 'download') {
        setMessage(t('Check the language pack in Downloads.'));
        return;
      }
      if (availability === 'unsupported' || availability === 'unavailable') {
        setMessage(t("Offline recognition is unavailable for this language. You can type your answer instead."));
        return;
      }
      if (availability === 'system_download') {
        setMessage(t("Downloading the system language pack…"));
        await selected.installLanguage?.(language);
      }
      const start = Date.now();
      if (controller.signal.aborted) return;
      const task = selected.transcribe(recordingUri, { language, hints: pickSpeechHints(hints.split(',')), signal: controller.signal }, setMessage);
      reading.current = task;
      const result = await task;
      if (controller.signal.aborted) return;
      setTranscription(result.candidates.map((text, index) => `${index + 1}. ${text}`).join('\n') || t("No speech detected."));
      const grade = expected.trim() ? gradeSpeech(result.candidates, [expected], language) : null;
      const differences = grade ? [
        ...grade.diff.expected.map(({ start, end }) => `missing: ${expected.slice(start, end)}`),
        ...grade.diff.heard.map(({ start, end }) => `extra: ${grade.transcript.slice(start, end)}`),
      ] : [];
      setDiagnostics(`${engine} · ${language} · ${availability} · ${Date.now() - start} ms${grade
        ? ` · ${grade.verdict} (${grade.score.toFixed(2)})${differences.length ? `\n${differences.join(' · ')}` : ''}` : ''}`);
      setMessage(t("Transcription complete."));
    } catch (error) {
      if (controller.signal.aborted) return;
      console.warn('Speech recognition failed:', error);
      setMessage(error instanceof Error ? error.message : t("Couldn’t transcribe the recording. Try again."));
    } finally {
      reading.current = null;
      recognizing.current = null;
      actionInProgress.current = false;
      if (!controller.signal.aborted) setIsBusy(false);
    }
  }

  async function playRecording() {
    if (!recordingUri || actionInProgress.current) return;
    actionInProgress.current = true;
    setIsBusy(true);

    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      player.replace(recordingUri);
      player.play();
    } catch {
      setMessage(t("Couldn’t play the recording."));
    } finally {
      actionInProgress.current = false;
      setIsBusy(false);
    }
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text style={styles.title} accessibilityRole="header">{t("Test voice recording")}</Text>
      <Text style={styles.control}>{t("Speech recognition")}</Text>
      <SelectField label={t("Speech recognition")} value={engine} disabled={isBusy || isRecording}
        options={availableEngines.map(id => ({ value: id, label: engineLabel(id) }))}
        onChange={value => { if (isAvailableEngine(value)) setEngine(value); }} />
      <Text style={styles.control}>{t("Language")}</Text>
      <SelectField label={t("Language")} value={language} disabled={isBusy || isRecording}
        options={tinyLanguages.map(code => ({ value: code, label: languageName(code) }))}
        onChange={setLanguage} />
      <Text style={styles.control}>{t("Expected answer")}</Text>
      <TextInput value={expected} onChangeText={setExpected} accessibilityLabel={t("Expected answer")} style={styles.input} />
      <Text style={styles.control}>{t("Hints, separated by commas")}</Text>
      <TextInput value={hints} onChangeText={setHints} accessibilityLabel={t("Hints, separated by commas")} style={styles.input} />
      <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
      <Button title={isRecording ? t("Stop recording") : t("Start recording")} onPress={toggleRecording} busy={isBusy} />
      {recordingUri && !isRecording && <>
        <Button title={t("Play recording")} variant="secondary" onPress={playRecording} disabled={isBusy} />
        <Button title={t("Transcribe recording")} variant="secondary" onPress={recognizeRecording} disabled={isBusy} />
      </>}
      {needsDownload && !isRecording && <Button title={t('Manage language packs')} variant="text"
        onPress={() => router.push('/settings/downloads')} disabled={isBusy} />}
      {transcription !== null && <Text style={styles.result}>{t("Result: {value}", { value: transcription })}</Text>}
      {diagnostics ? <Text style={styles.result} selectable>{diagnostics}</Text> : null}
      <StatusBar style="auto" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.xs },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  control: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', marginTop: spacing.xs },
  input: { minHeight: 48, backgroundColor: colors.surface, borderRadius: radius.input, padding: spacing.sm,
    color: colors.text, fontSize: fontSize.body, borderWidth: 1, borderColor: colors.border },
  result: { color: colors.text, fontSize: fontSize.body },
  message: { marginVertical: spacing.xs, fontSize: fontSize.caption, textAlign: 'center', color: colors.muted },
});
