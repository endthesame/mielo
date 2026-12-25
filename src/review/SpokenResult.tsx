import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from '../i18n/use-translation';
import { asWave } from '../speech/audio-attempt';
import type { DiffSegment, SpeechGrade } from '../speech/grader';
import { pronunciationEngine } from '../pronunciation';
import { Host, Icon } from '@expo/ui';
import SuccessMark from '../practice/success-mark';
import PronunciationButton from './PronunciationButton';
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

  return <View style={styles.panel}>
    <View style={[styles.feedback, grade.verdict === 'exact' && styles.correctFeedback, grade.verdict === 'close' && styles.closeFeedback]}>
      {grade.verdict === 'exact' && <SuccessMark onCardBack />}
      <Text style={[styles.verdict, grade.verdict === 'exact' ? styles.correct : grade.verdict === 'close' ? styles.close : styles.miss]}
        accessibilityLiveRegion="polite">
        {grade.verdict === 'exact' ? t("Answer matches") : grade.verdict === 'close' ? t("Close match") : t("The answers differ")}
      </Text>
    </View>
    <View style={styles.target}>
      <Text style={styles.label}>{t("On the card")}</Text>
      <PronunciationButton text={expected} language={language} displayText={highlightDiff(expected, grade.diff.expected)} inline
        onPlay={() => { request.current++; player.pause(); }} />
    </View>
    <View style={styles.heard}>
      <Text style={styles.label}>{t("What Mielo heard")}</Text>
      <View style={[styles.answerRow, stackPlayback && styles.stackedPlayback]}>
        <Text style={styles.transcript} selectable>{highlightDiff(grade.transcript, grade.diff.heard) ?? grade.transcript}</Text>
        <Pressable style={({ pressed }) => [styles.play, playing && styles.playing, pressed && styles.pressed]}
          accessibilityRole="button" accessibilityLabel={playing ? t("Stop playback") : t("Hear my recording")}
          onPress={() => void play()}>
          <Host matchContents pointerEvents="none"><Icon name={playing ? 'stop.fill' : 'play.fill'} size={18} color={colors.primaryDark} /></Host>
        </Pressable>
      </View>
      {error && <Text style={styles.miss} accessibilityLiveRegion="polite">{t("Couldn’t play the recording.")}</Text>}
    </View>
  </View>;
}

function highlightDiff(text: string, segments: readonly DiffSegment[]) {
  if (!segments.length) return undefined;
  return segments.map(({ start, end, kind }, index) => <Text key={start}>
    {index === 0 && text.slice(0, start)}
    <Text style={kind === 'missing' ? styles.missingWord : styles.extraWord}>{text.slice(start, end)}</Text>
    {text.slice(end, segments[index + 1]?.start ?? text.length)}
  </Text>);
}

const styles = StyleSheet.create({
  panel: { gap: spacing.sm },
  feedback: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.xs, borderRadius: radius.input },
  correctFeedback: { backgroundColor: colors.successSoft },
  closeFeedback: { backgroundColor: colors.cautionSoft },
  verdict: { flexShrink: 1, fontSize: fontSize.heading, fontWeight: '700' },
  correct: { color: colors.success },
  close: { color: colors.caution },
  miss: { color: colors.danger },
  target: { gap: spacing.xs },
  heard: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: spacing.sm, gap: spacing.xs },
  label: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600' },
  answerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  stackedPlayback: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing.xs },
  transcript: { color: colors.text, fontSize: fontSize.heading, flexShrink: 1 },
  missingWord: { color: colors.muted, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  extraWord: { color: colors.caution, backgroundColor: colors.peach, textDecorationLine: 'underline' },
  play: { width: 48, height: 48, borderRadius: radius.button, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { opacity: 0.7 },
});
