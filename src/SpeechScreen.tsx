import { useTranslation } from './i18n/use-translation';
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
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { tinyLanguages } from './speech/tinyasr/models';
import { tinyAvailable } from './speech/tinyasr/engine';
import { missingModelMessage, speechEngines } from './speech';
import { defaultSpeechSettings } from './speech/speech-settings';
import type { SpeechEngineId } from './speech/speech-engine';
import { gradeSpeech } from './speech/grader';
import { pickSpeechHints } from './speech/context-hints';
import { Host, Picker } from '@expo/ui';
import { File } from 'expo-file-system';
import { languageName } from './languages/languages';
import { colors } from './theme';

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
        setMessage(missingModelMessage(engine));
        return;
      }
      if (availability === 'unsupported' || availability === 'unavailable') {
        setMessage(t("Offline recognition is unavailable for this language. Try Whisper or type your answer."));
        return;
      }
      if (availability === 'system_download') {
        setMessage(t("Downloading the Apple language pack…"));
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
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Text style={styles.title} accessibilityRole="header">{t("Test voice recording")}</Text>
      <Host matchContents={{ vertical: true }} style={styles.control} colorScheme="light">
        <Picker selectedValue={engine} enabled={!isBusy && !isRecording} accessibilityLabel={t("Recognition engine")}
          onValueChange={(value) => { if (value === 'ios_native' || value === 'whisper' || value === 'tinyasr') setEngine(value); }}>
          {process.env.EXPO_OS === 'ios' && <Picker.Item value="ios_native" label={t("Apple (offline)")} />}
          <Picker.Item value="whisper" label="Whisper" />
          {tinyAvailable && <Picker.Item value="tinyasr" label="TinyASR" />}
        </Picker>
      </Host>
      <Host matchContents={{ vertical: true }} style={styles.control} colorScheme="light">
        <Picker selectedValue={language} enabled={!isBusy && !isRecording} accessibilityLabel={t("Language")}
          onValueChange={(value) => { if (typeof value === 'string') setLanguage(value); }}>
          {tinyLanguages.map((code) => <Picker.Item key={code} value={code} label={languageName(code)} />)}
        </Picker>
      </Host>
      <Text style={styles.control}>{t("Expected answer")}</Text>
      <TextInput value={expected} onChangeText={setExpected} accessibilityLabel={t("Expected answer")} style={styles.input} />
      <Text style={styles.control}>{t("Hints, separated by commas")}</Text>
      <TextInput value={hints} onChangeText={setHints} accessibilityLabel={t("Hints, separated by commas")} style={styles.input} />
      <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
      <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={toggleRecording} disabled={isBusy} accessibilityRole="button" accessibilityState={{ busy: isBusy }}>
        <Text style={styles.buttonText}>{isRecording ? t("Stop recording") : t("Start recording")}</Text>
      </Pressable>
      {recordingUri && !isRecording && (
        <>
          <Pressable style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]} onPress={playRecording} disabled={isBusy} accessibilityRole="button">
            <Text style={styles.secondaryButtonText}>{t("Play recording")}</Text>
          </Pressable>
          <Pressable style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]} onPress={recognizeRecording} disabled={isBusy} accessibilityRole="button">
            <Text style={styles.secondaryButtonText}>{t("Transcribe recording")}</Text>
          </Pressable>
        </>
      )}
      {needsDownload && !isRecording && <Pressable accessibilityRole="button" disabled={isBusy}
        onPress={() => router.push('/settings/downloads')} style={styles.secondaryButton}>
        <Text style={styles.secondaryButtonText}>{t('Manage speech models')}</Text>
      </Pressable>}
      {transcription !== null && <Text style={styles.result}>{t("Result: {value}", { value: transcription })}</Text>}
      {diagnostics ? <Text style={styles.result} selectable>{diagnostics}</Text> : null}
      <StatusBar style="auto" />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%', maxWidth: 560, alignSelf: 'center',
    backgroundColor: colors.background,
    alignItems: 'center',
    padding: 24,
  },
  title: { fontSize: 32, fontWeight: '700' },
  control: { alignSelf: 'stretch', marginTop: 12 },
  input: { alignSelf: 'stretch', minHeight: 44, backgroundColor: colors.surface, borderRadius: 12, padding: 12 },
  result: { marginTop: 20, fontSize: 18, textAlign: 'center' },
  message: { marginTop: 32, marginBottom: 20, textAlign: 'center', color: colors.muted },
  button: { backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 20 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  secondaryButton: { marginTop: 8, minHeight: 44, padding: 12 },
  pressed: { opacity: 0.7 },
  secondaryButtonText: { color: colors.primaryDark, fontWeight: '600', fontSize: 16 },
});
