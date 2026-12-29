import { asDownloadError } from '../downloads/errors';
import { useTranslation } from '../i18n/use-translation';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { Host, Icon } from '@expo/ui';
import { AudioAttempt } from '../speech/audio-attempt';
import type { SpeechGrade } from '../speech/grader';
import { SpokenAnswerAttempt } from '../speech/spoken-answer-attempt';
import type { SpeechPart } from '../speech/speech-language';
import { missingModelMessage, resolveSpeechEngine, speechEngines } from '../speech';
import { t as message } from '../i18n/messages';
import { languageName } from '../languages/languages';
import { downloadSizeLabel } from '../utils/download-size';
import type { LiveSpeechSession, SpeechDownload } from '../speech/speech-engine';
import type { SpeechSettings } from '../speech/speech-settings';
import { useSharedValue } from 'react-native-reanimated';
import VoiceWave, { WaveHistory } from './VoiceWave';
import { colors, fontSize, spacing } from '../theme';
import Button from '../components/Button';

type Props = {
  children: ReactNode;
  language: string;
  phrase: boolean;
  hints: () => Promise<readonly string[]>;
  settings: SpeechSettings;
  targets: readonly (string | null)[];
  parts: readonly SpeechPart[];
  onProgress: (confirmed: readonly number[]) => void;
  onActivity: (active: boolean) => void;
  onResult: (grade: SpeechGrade, audio: ArrayBuffer) => void;
  onSettings: () => void;
};

type Attempt = {
  audio: AudioAttempt;
  segments: Map<number, string>;
  wave: WaveHistory;
  answer: SpokenAnswerAttempt;
  session?: LiveSpeechSession;
  ending: boolean;
  cancellation: AbortController;
  micStart?: Promise<void>;
  micStop?: Promise<void>;
  sessionClose?: Promise<void>;
};
type Phase = 'idle' | 'preparing' | 'listening' | 'finishing';

// A new card can mount while the previous attempt is releasing the audio session.
let audioCleanup = Promise.resolve();

export default function VoiceAnswer({ children, language, phrase, hints, settings, targets, parts, onProgress, onActivity, onResult, onSettings }: Props) {
  const t = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  const attempting = phase !== 'idle';
  useEffect(() => { onActivity(attempting); }, [attempting, onActivity]);
  const [status, setStatus] = useState('');
  const [offerSettings, setOfferSettings] = useState(false);
  const [installable, setInstallable] = useState<'system' | SpeechDownload | null>(null);
  const [installing, setInstalling] = useState(false);
  const [transcript, setTranscript] = useState('');
  const levels = useSharedValue<number[]>([]);
  const active = useRef<Attempt | null>(null);
  const installation = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => { installation.current?.abort(); installation.current = null; }, []);
  const { stream } = useAudioStream({
    sampleRate: 16000, channels: 1, encoding: 'int16',
    onBuffer(buffer) {
      const current = active.current;
      if (!current?.session || current.ending) return;
      if (buffer.sampleRate !== 16000 || buffer.channels !== 1 || buffer.data.byteLength % 2 !== 0) {
        fail(current, new Error(message("Unsupported microphone format. You can type your answer instead.")));
        return;
      }
      if (!buffer.data.byteLength) return;
      const done = current.audio.push(buffer.data, current.answer.hasWordProgress);
      const history = current.wave.push(current.audio.level, buffer.data.byteLength / 2, buffer.sampleRate);
      if (history) levels.value = history;
      current.session.pushAudio(current.audio.lastChunk);
      if (done) void finalize(current);
    },
  });
  const streamRef = useRef(stream);
  streamRef.current = stream;

  function stopMic() {
    try { if (streamRef.current.isStreaming) streamRef.current.stop(); }
    catch (error) { console.warn('Could not stop the microphone:', error); }
  }

  function stopRecording(current: Attempt) {
    if (current.micStop || !current.micStart) return current.micStop;
    stopMic();
    current.micStop = current.micStart.catch(() => {}).then(async () => {
      stopMic();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    });
    audioCleanup = current.micStop.catch(console.warn);
    return current.micStop;
  }

  function closeSession(current: Attempt) {
    current.sessionClose ??= current.session?.close();
    return current.sessionClose;
  }

  function cancel() {
    const current = active.current;
    if (!current) return;
    active.current = null;
    stopRecording(current);
    current.cancellation.abort();
    void closeSession(current)?.catch(console.warn);
  }

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' && active.current) {
        cancel();
        setPhase('idle');
        setStatus(message("Listening stopped."));
        setTranscript('');
        onProgress([]);
      }
    });
    return () => { subscription.remove(); if (active.current) cancel(); };
  }, []);

  function fail(current: Attempt, error: unknown) {
    if (active.current !== current) return;
    cancel();
    setOfferSettings(true);
    setPhase('idle');
    setTranscript('');
    onProgress([]);
    setStatus(error instanceof Error ? error.message : t("Couldn’t recognize speech. Try again or type your answer."));
  }

  async function finalize(current: Attempt, liveGrade?: SpeechGrade) {
    if (active.current !== current || current.ending || !current.session) return;
    current.ending = true;
    setPhase('finishing');
    if (!liveGrade) setStatus(t("Checking your answer…"));
    const stopping = stopRecording(current);
    if (liveGrade) void closeSession(current)?.catch(console.warn);
    try {
      await stopping;
      if (active.current !== current) return;
      const audio = current.audio.pcm();
      const grade = liveGrade ?? (current.audio.hasSpeech
        ? current.answer.finish((await current.session.finish(audio)).candidates) : null);
      if (!liveGrade) await closeSession(current);
      if (active.current !== current) return;
      active.current = null;
      setPhase('idle');
      setStatus('');
      if (grade) onResult(grade, audio);
      else {
        setStatus(t("No speech detected."));
        setTranscript('');
        onProgress([]);
      }
    } catch (error) { fail(current, error); }
  }

  async function installLanguage() {
    if (!installable || installation.current) return;
    const request = new AbortController();
    installation.current = request;
    setInstalling(true);
    try {
      if (installable === 'system') {
        setStatus(t("Downloading the Apple language pack…"));
        await speechEngines.ios_native.installLanguage?.(language);
      } else {
        setStatus(t('Checking model…'));
        await installable.install(value => {
          if (!request.signal.aborted) setStatus(value);
        }, request.signal);
      }
      if (installation.current !== request) return;
      setInstallable(null);
      setOfferSettings(false);
      setStatus(t("Language pack ready. Tap the microphone to answer."));
    } catch (reason) {
      if (installation.current !== request) return;
      if (request.signal.aborted) setStatus('');
      else if (installable === 'system') setStatus(t("Couldn’t download the language pack. Check your connection and try again."));
      else setStatus(asDownloadError(reason).message);
    } finally {
      if (installation.current === request) {
        installation.current = null;
        setInstalling(false);
      }
    }
  }

  async function start() {
    if (active.current || AppState.currentState !== 'active') return;
    const current: Attempt = {
      segments: new Map(), wave: new WaveHistory(),
      audio: new AudioAttempt(phrase, settings.autoStop),
      answer: new SpokenAnswerAttempt(parts, targets, language),
      ending: false,
      cancellation: new AbortController(),
    };
    active.current = current;
    setTranscript('');
    onProgress([]);
    levels.value = [];
    setInstallable(null);
    setOfferSettings(false);
    setPhase('preparing');
    setStatus(t("Preparing microphone…"));
    try {
      await audioCleanup;
      if (active.current !== current) return;
      const { engine, availability } = await resolveSpeechEngine(settings.engine, language);
      if (active.current !== current) return;
      if (availability === 'system_download') {
        setInstallable('system');
        throw new Error(t("Download the Apple language pack to recognize this language offline."));
      }
      if (availability === 'download') {
        const download = engine.languageDownload?.(language);
        if (download) {
          cancel();
          setPhase('idle');
          setStatus('');
          setInstallable(download);
          return;
        }
      }
      if (availability !== 'ready') throw new Error(availability === 'download'
        ? missingModelMessage(settings.engine)
        : t("Offline recognition is unavailable for this language. Try Whisper or type your answer."));
      const permission = await requestRecordingPermissionsAsync();
      if (active.current !== current) return;
      if (!permission.granted) throw new Error(t("Microphone access is unavailable. You can type your answer instead."));
      const vocabulary = settings.useHints ? await hints().catch((error) => {
        console.warn('Could not load speech hints:', error);
        return [];
      }) : [];
      if (active.current !== current) return;
      const session = await engine.startLive({ language, hints: vocabulary, signal: current.cancellation.signal, trackPhrase: current.answer.tracksWords },
        (update) => {
          if (active.current !== current || current.ending) return;
          if (!current.audio.hasSpeech) return;
          const { confirmed, grade } = current.answer.observe(update);
          if (current.answer.tracksWords) onProgress(confirmed);
          if (update.text.trim() || update.confirmedText !== undefined) {
            current.segments.set(update.segment, update.text.trim());
            setTranscript([...current.segments.values()].join(' '));
          }
          if (grade) void finalize(current, grade);
        },
        (error) => fail(current, error),
        (value) => { if (active.current === current) setStatus(value); },
      );
      if (active.current !== current) { await session.close(); return; }
      current.session = session;
      current.micStart = setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).then(async () => {
        if (active.current === current && !current.ending) await streamRef.current.start();
      });
      await current.micStart;
      if (active.current !== current || current.ending) return;
      setPhase('listening');
      setStatus(t("Listening…"));
    } catch (error) { fail(current, error); }
  }

  return <View style={styles.container}>
    <View style={[styles.row, phase !== 'idle' && styles.centered]}>
    {phase === 'idle' ? children : null}
    {phase === 'listening' && <VoiceWave levels={levels} left />}
    <Pressable disabled={installing || phase === 'finishing'} onPress={() => {
      if (phase === 'idle') void start();
      else if (phase === 'preparing') { cancel(); setPhase('idle'); setStatus(''); }
      else if (active.current) void finalize(active.current);
    }} style={({ pressed }) => [styles.button, phase === 'listening' && styles.active, pressed && styles.pressed]}
      accessibilityRole="button" accessibilityLabel={phase === 'idle' ? t("Start voice input") : t("Stop voice input")}
      accessibilityState={{ busy: phase === 'preparing' || phase === 'finishing', disabled: installing || phase === 'finishing', selected: phase === 'listening' }}>
      <Host matchContents pointerEvents="none"><Icon name={phase === 'idle' ? 'mic' : 'mic.fill'} size={22} color={colors.warmInk} /></Host>
    </Pressable>
    {phase === 'listening' && <VoiceWave levels={levels} />}
    </View>
    {phase === 'listening' && transcript
      ? <Text style={styles.transcript} numberOfLines={2} ellipsizeMode="head"
          accessibilityLabel={t("Heard: {value}", { value: transcript })}>{transcript}</Text>
      : status ? <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text> : null}
    {installable && installable !== 'system' && !installing &&
      <Text style={styles.status}>{installable.languages.map(code => languageName(code)).join(' · ')}{'\n'}{downloadSizeLabel(installable.bytes)}</Text>}
    {installable && (installing && installable !== 'system'
      ? <Button title={t('Cancel')} variant="text" onPress={() => installation.current?.abort()} />
      : <Button title={t("Download language pack")} variant="text" disabled={installing} onPress={() => void installLanguage()} />)}
    {offerSettings && !installing && <Button title={t("Voice settings")} variant="text" onPress={onSettings} />}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  centered: { justifyContent: 'center' },
  button: { backgroundColor: colors.peach, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  active: { borderColor: colors.orange },
  transcript: { color: colors.text, textAlign: 'center', fontSize: fontSize.heading, fontWeight: '500' },
  pressed: { opacity: 0.7 },
  status: { color: colors.muted, textAlign: 'center' },
});
