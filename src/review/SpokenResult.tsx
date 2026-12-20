import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from '../i18n/use-translation';
import { asWave } from '../speech/audio-attempt';
import type { SpeechGrade } from '../speech/grader';
import { pronunciationEngine } from '../pronunciation';
import Button from '../components/Button';
import { Host, Icon } from '@expo/ui';
import PronunciationButton from './PronunciationButton';
import { heardPartIndexes } from '../speech/phrase-progress';
import { speechLanguage, speechParts } from '../speech/speech-language';
import { colors, fontSize, radius, spacing } from '../theme';

export default function SpokenResult({ grade, audio, visible, expected, language }: {
  grade: SpeechGrade; audio: ArrayBuffer; visible: boolean; expected: string; language: string;
}) {
  const t = useTranslation();
  const stackPlayback = useWindowDimensions().fontScale >= 1.8;
  const player = useAudioPlayer();
  const { playing } = useAudioPlayerStatus(player);
  const clip = useRef<File | null>(null);
  const request = useRef(0);
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const stop = () => { request.current++; player.pause(); };
    if (!visible) stop();
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') stop(); });
    return () => { subscription.remove(); request.current++; };
  }, [player, visible]);
  useEffect(() => () => {
    try { if (clip.current?.exists) clip.current.delete(); }
    catch (error) { console.warn('Could not remove the voice clip:', error); }
  }, []);

  async function play() {
    const id = ++request.current;
    setError(false);
    try {
      if (playing) { player.pause(); return; }
      await pronunciationEngine.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (id !== request.current) return;
      if (!clip.current) {
        const recording = new File(Paths.cache, `voice-answer-${randomUUID()}.wav`);
        recording.write(asWave(audio));
        clip.current = recording;
      }
      player.replace(clip.current.uri);
      player.play();
    } catch { if (id === request.current) setError(true); }
  }

  const targetParts = speechParts(expected, speechLanguage(language));
  const recognized = new Set(heardPartIndexes(targetParts, grade.transcript, language));
  const showHighlights = grade.verdict !== 'exact' && recognized.size > 0 && recognized.size < targetParts.length;
  const targetText = showHighlights ? targetParts.map(({ text, start }, index) => {
    const end = start + text.length;
    return <Text key={start}>
      {index === 0 && expected.slice(0, start)}
      <Text style={recognized.has(index) && styles.matchedWord}>{text}</Text>
      {expected.slice(end, targetParts[index + 1]?.start ?? expected.length)}
    </Text>;
  }) : undefined;

  return <View style={styles.panel}>
    <Text style={[styles.verdict, accepted || grade.verdict === 'exact' ? styles.correct : grade.verdict === 'close' ? styles.close : styles.miss]}
      accessibilityLiveRegion="polite">
      {accepted ? t("Answer accepted") : grade.verdict === 'exact' ? t("Answer matches") : grade.verdict === 'close' ? t("Close match") : t("The answers differ")}
    </Text>
    <View style={styles.target}>
      <Text style={styles.label}>{t("On the card")}</Text>
      <PronunciationButton text={expected} language={language} displayText={targetText} inline
        onPlay={() => { request.current++; player.pause(); }} />
    </View>
    <View style={styles.heard}>
      <Text style={styles.label}>{t("What Mielo heard")}</Text>
      <View style={[styles.answerRow, stackPlayback && styles.stackedPlayback]}>
        <Text style={styles.transcript} selectable>{grade.transcript}</Text>
        <Pressable style={({ pressed }) => [styles.play, playing && styles.playing, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={playing ? t("Stop playback") : t("Hear my recording")}
          onPress={() => void play()}>
          <Host matchContents pointerEvents="none"><Icon name={playing ? 'stop.fill' : 'play.fill'} size={18} color={colors.primaryDark} /></Host>
        </Pressable>
      </View>
      {error && <Text style={styles.miss} accessibilityLiveRegion="polite">{t("Couldn’t play the recording.")}</Text>}
    </View>
    {!accepted && grade.verdict !== 'exact' &&
      <Button title={t("Accept my answer")} variant="text" style={styles.action} onPress={() => setAccepted(true)} />}
  </View>;
}

const styles = StyleSheet.create({
  panel: { gap: spacing.sm },
  verdict: { fontSize: fontSize.heading, fontWeight: '700' },
  correct: { color: colors.success },
  close: { color: colors.caution },
  miss: { color: colors.danger },
  target: { gap: spacing.xs },
  heard: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, gap: spacing.xs },
  label: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600' },
  answerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  stackedPlayback: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing.xs },
  transcript: { color: colors.text, fontSize: fontSize.heading, flexShrink: 1 },
  matchedWord: { color: colors.primaryDark, textDecorationLine: 'underline' },
  play: { width: 48, height: 48, borderRadius: radius.button, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { opacity: 0.7 },
  action: { alignSelf: 'flex-start', paddingHorizontal: 0 },
});
