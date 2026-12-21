import { useTranslation } from '../i18n/use-translation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { requestRecordingPermissionsAsync, setAudioModeAsync, useAudioStream } from 'expo-audio';
import { Host, Icon } from '@expo/ui';
import { AudioAttempt } from '../speech/audio-attempt';
import { speechEngines } from '../speech';
import { t as message } from '../i18n/messages';
import type { LiveSpeechSession, SpeechResult } from '../speech/speech-engine';
import type { SpeechSettings } from '../speech/speech-settings';
import { colors, spacing } from '../theme';
import Button from '../components/Button';

type Props = {
  language: string;
  phrase: boolean;
  hints: () => Promise<readonly string[]>;
  settings: SpeechSettings;
  isExactAnswer: (text: string) => boolean;
  onPartial: (text: string) => void;
  onActivity: (active: boolean) => void;
  onResult: (result: SpeechResult, audio: ArrayBuffer) => void;
  onSettings: () => void;
};

type Attempt = {
  audio: AudioAttempt;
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

export default function VoiceAnswer({ language, phrase, hints, settings, isExactAnswer, onPartial, onActivity, onResult, onSettings }: Props) {
  const t = useTranslation();
  const [phase, setPhase] = useState<Phase>('idle');
  const attempting = phase !== 'idle';
  useEffect(() => { onActivity(attempting); }, [attempting, onActivity]);
  const [status, setStatus] = useState('');
  const [offerSettings, setOfferSettings] = useState(false);
  const [installable, setInstallable] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const active = useRef<Attempt | null>(null);
  const installation = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { installation.current = null; }, []);
  const { stream } = useAudioStream({
    sampleRate: 16000, channels: 1, encoding: 'int16',
    onBuffer(buffer) {
      const current = active.current;
      if (!current?.session || current.ending) return;
      if (buffer.sampleRate !== 16000 || buffer.channels !== 1 || buffer.data.byteLength % 2 !== 0) {
        fail(current, new Error(message("Unsupported microphone format. You can type your answer instead.")));
        return;
      }
      const done = current.audio.push(buffer.data);
      setSpeaking(Boolean(current.audio.level));
      current.session.pushAudio(buffer.data);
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
        onPartial('');
      }
    });
    return () => { subscription.remove(); if (active.current) cancel(); };
  }, []);

  function fail(current: Attempt, error: unknown) {
    if (active.current !== current) return;
    cancel();
    setOfferSettings(true);
    setPhase('idle');
    onPartial('');
    setStatus(error instanceof Error ? error.message : t("Couldn’t recognize speech. Try again or type your answer."));
  }

  async function finalize(current: Attempt, exactText?: string) {
    if (active.current !== current || current.ending || !current.session) return;
    current.ending = true;
    setPhase('finishing');
    if (!exactText) setStatus(t("Checking your answer…"));
    const stopping = stopRecording(current);
    if (exactText) void closeSession(current)?.catch(console.warn);
    try {
      await stopping;
      if (active.current !== current) return;
      const audio = current.audio.pcm();
      const result = exactText ? { candidates: [exactText] }
        : current.audio.hasSpeech ? await current.session.finish(audio) : { candidates: [] };
      if (!exactText) await closeSession(current);
      if (active.current !== current) return;
      active.current = null;
      setPhase('idle');
      setStatus('');
      if (result.candidates.length) onResult(result, audio);
      else {
        setStatus(t("No speech detected."));
        onPartial('');
      }
    } catch (error) { fail(current, error); }
  }

  async function installLanguage() {
    if (installation.current) return;
    const request = Symbol();
    installation.current = request;
    setInstalling(true);
    setStatus(t("Downloading the Apple language pack…"));
    try {
      await speechEngines.ios_native.installLanguage?.(language);
      if (installation.current !== request) return;
      setInstallable(false);
      setOfferSettings(false);
      setStatus(t("Language pack ready. Tap the microphone to answer."));
    } catch {
      if (installation.current === request) setStatus(t("Couldn’t download the language pack. Check your connection and try again."));
    } finally {
      if (installation.current === request) {
        installation.current = null;
        setInstalling(false);
      }
    }
  }

  async function start() {
    if (active.current || AppState.currentState !== 'active') return;
    const current: Attempt = { audio: new AudioAttempt(phrase, settings.autoStop), ending: false, cancellation: new AbortController() };
    active.current = current;
    setSpeaking(false);
    setInstallable(false);
    setOfferSettings(false);
    setPhase('preparing');
    setStatus(t("Preparing microphone…"));
    try {
      await audioCleanup;
      if (active.current !== current) return;
      let engine = speechEngines[settings.engine];
      let availability = await engine.checkAvailability(language);
      if (settings.engine === 'ios_native' && availability !== 'ready' &&
          await speechEngines.whisper.checkAvailability(language) === 'ready') {
        engine = speechEngines.whisper;
        availability = 'ready';
      }
      if (active.current !== current) return;
      if (availability === 'system_download') {
        setInstallable(true);
        throw new Error(t("Download the Apple language pack to recognize this language offline."));
      }
      if (availability !== 'ready') throw new Error(availability === 'download'
        ? t("Download the Whisper model in Mielo settings to use voice answers.")
        : t("Offline recognition is unavailable for this language. Try Whisper or type your answer."));
      const permission = await requestRecordingPermissionsAsync();
      if (active.current !== current) return;
      if (!permission.granted) throw new Error(t("Microphone access is unavailable. You can type your answer instead."));
      const vocabulary = settings.useHints ? await hints().catch((error) => {
        console.warn('Could not load speech hints:', error);
        return [];
      }) : [];
      if (active.current !== current) return;
      const session = await engine.startLive({ language, hints: vocabulary, signal: current.cancellation.signal },
        (text) => {
          if (active.current !== current || current.ending) return;
          if (current.audio.hasSpeech && isExactAnswer(text)) {
            void finalize(current, text);
          } else {
            onPartial(text);
          }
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
    <Pressable disabled={installing || phase === 'finishing'} onPress={() => {
      if (phase === 'idle') void start();
      else if (phase === 'preparing') { cancel(); setPhase('idle'); setStatus(''); }
      else if (active.current) void finalize(active.current);
    }} style={({ pressed }) => [styles.button, phase === 'listening' && styles.active, speaking && phase === 'listening' && styles.speaking, pressed && styles.pressed]}
      accessibilityRole="button" accessibilityLabel={phase === 'idle' ? t("Start voice input") : t("Stop voice input")}
      accessibilityState={{ busy: phase === 'preparing' || phase === 'finishing', disabled: installing || phase === 'finishing', selected: phase === 'listening' }}>
      <Host matchContents pointerEvents="none"><Icon name={phase === 'idle' ? 'mic' : 'mic.fill'} size={22} color={colors.primaryDark} /></Host>
    </Pressable>
    {status ? <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text> : null}
    {installable && <Button title={t("Download language pack")} variant="text" disabled={installing} onPress={() => void installLanguage()} />}
    {offerSettings && !installing && <Button title={t("Voice settings")} variant="text" onPress={onSettings} />}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs, flexShrink: 1 },
  button: { backgroundColor: colors.softBlue, width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: 'transparent' },
  active: { backgroundColor: colors.peach },
  speaking: { borderColor: colors.orange },
  pressed: { opacity: 0.7 },
  status: { color: colors.muted, maxWidth: 240 },
});
