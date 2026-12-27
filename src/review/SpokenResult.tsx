import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import { useTranslation } from '../i18n/use-translation';
import { asWave } from '../speech/audio-attempt';
import type { DiffSegment, SpeechGrade } from '../speech/grader';
import { pronunciationEngine } from '../pronunciation';
import { Host, Icon } from '@expo/ui';
import { LibraryIcon } from '../decks/library-controls';
import { colors, fontSize, radius, spacing } from '../theme';

export type RecordingControls = { stop: () => void };

export default function SpokenResult({ grade, audio, visible, expected, ref }: {
  grade: SpeechGrade; audio: ArrayBuffer; visible: boolean; expected: string; ref?: Ref<RecordingControls>;
}) {
  const t = useTranslation();
  const [expanded, setExpanded] = useState(false);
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

  useImperativeHandle(ref, () => ({ stop() { request.current++; player.pause(); } }), [player]);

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
    {grade.verdict !== 'exact' && <View style={styles.comparison}>
      <Text style={styles.label}>{t("Your answer")}: <Text style={styles.value}>
        {highlightDiff(grade.transcript, grade.diff.heard) ?? (grade.transcript || '—')}
      </Text></Text>
      <Text style={styles.label}>{t("On the card")}: <Text style={styles.value}>
        {highlightDiff(expected, grade.diff.expected) ?? expected}
      </Text></Text>
    </View>}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)}
      style={({ pressed }) => [styles.disclosure, pressed && styles.pressed]}>
      <LibraryIcon name={expanded ? 'chevron.down' : 'chevron.right'} size={12} color={colors.muted} />
      <Text style={styles.label}>{t("Transcript")}</Text>
    </Pressable>
    {expanded && <View style={styles.heard}>
      <Text style={styles.value} selectable>{grade.transcript || '—'}</Text>
      <Pressable style={({ pressed }) => [styles.play, playing && styles.playing, pressed && styles.pressed]}
        accessibilityRole="button" accessibilityLabel={playing ? t("Stop playback") : t("Hear my recording")}
        onPress={() => void play()}>
        <Host matchContents pointerEvents="none"><Icon name={playing ? 'stop.fill' : 'play.fill'} size={18} color={colors.primaryDark} /></Host>
      </Pressable>
    </View>}
    {error && <Text style={styles.miss} accessibilityLiveRegion="polite">{t("Couldn’t play the recording.")}</Text>}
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
  panel: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  comparison: { gap: spacing.xxs, paddingTop: spacing.xs },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  heard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingBottom: spacing.xs },
  label: { color: colors.muted, fontSize: fontSize.caption, flexShrink: 1 },
  value: { color: colors.text, fontSize: fontSize.caption, fontWeight: '600', flex: 1 },
  missingWord: { color: colors.text, textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  extraWord: { color: colors.caution, textDecorationLine: 'underline' },
  miss: { color: colors.danger },
  play: { width: 44, height: 44, borderRadius: radius.round, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { opacity: 0.7 },
});
