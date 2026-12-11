import { useTranslation } from './i18n/use-translation';
import { useRef, useState } from 'react';
import {
  RecordingPresets,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
} from 'expo-audio';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { speechEngine, type SpeechLanguage } from './speech';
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
  const recorder = useAudioRecorder(recordingOptions);
  const player = useAudioPlayer();
  const [isRecording, setIsRecording] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [recordingUri, setRecordingUri] = useState<string | null>(null);
  const [language, setLanguage] = useState<SpeechLanguage>('ko');
  const [transcription, setTranscription] = useState<string | null>(null);
  const [message, setMessage] = useState(t("Tap the button and say a word."));
  const actionInProgress = useRef(false);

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
    try {
      const result = await speechEngine.transcribe(recordingUri, language, setMessage);
      setTranscription(result || t("No speech detected."));
      setMessage(t("Transcription complete."));
    } catch (error) {
      console.error('Speech recognition failed:', error);
      setMessage(error instanceof Error ? error.message : t("Couldn’t transcribe the recording. Try again."));
    } finally {
      actionInProgress.current = false;
      setIsBusy(false);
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
    <View style={styles.container}>
      <Text style={styles.title}>{t("Debug")}</Text>
      <Text style={styles.subtitle}>{t("Test voice recording")}</Text>
      <View style={styles.languages}>
        {(['ko', 'ja'] as const).map((item) => (
          <Pressable key={item} disabled={isBusy || isRecording} onPress={() => { setLanguage(item); setTranscription(null); }}
            accessibilityRole="button" accessibilityState={{ selected: language === item, disabled: isBusy || isRecording }}>
            <Text style={[styles.language, language === item && styles.selectedLanguage]}>
              {item === 'ko' ? t("Korean") : t("Japanese")}
            </Text>
          </Pressable>
        ))}
      </View>
      <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
      <Pressable style={styles.button} onPress={toggleRecording} disabled={isBusy}>
        <Text style={styles.buttonText}>{isRecording ? t("Stop recording") : t("Start recording")}</Text>
      </Pressable>
      {recordingUri && !isRecording && (
        <>
          <Pressable style={styles.secondaryButton} onPress={playRecording} disabled={isBusy}>
            <Text style={styles.secondaryButtonText}>{t("Play recording")}</Text>
          </Pressable>
          <Pressable style={styles.secondaryButton} onPress={recognizeRecording} disabled={isBusy}>
            <Text style={styles.secondaryButtonText}>{t("Transcribe word")}</Text>
          </Pressable>
        </>
      )}
      {transcription !== null && <Text style={styles.result}>{t("Result: {value}", { value: transcription })}</Text>}
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: { fontSize: 32, fontWeight: '700' },
  subtitle: { marginTop: 8, fontSize: 16, color: colors.muted },
  languages: { flexDirection: 'row', gap: 20, marginTop: 24 },
  language: { color: colors.muted, padding: 12, borderRadius: 12, backgroundColor: colors.surface },
  selectedLanguage: { color: colors.primaryDark, fontWeight: '700', backgroundColor: colors.softBlue },
  result: { marginTop: 20, fontSize: 18, textAlign: 'center' },
  message: { marginTop: 32, marginBottom: 20, textAlign: 'center', color: colors.muted },
  button: { backgroundColor: colors.primary, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 20 },
  buttonText: { color: '#fff', fontWeight: '600', fontSize: 16 },
  secondaryButton: { marginTop: 16, padding: 12 },
  secondaryButtonText: { color: colors.primaryDark, fontWeight: '600', fontSize: 16 },
});
