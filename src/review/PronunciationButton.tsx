import { useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Host, Icon } from '@expo/ui';
import { useFocusEffect } from 'expo-router';
import { pronunciationEngine } from '../pronunciation';
import { colors, fontSize, radius, spacing } from '../theme';

export default function PronunciationButton({ text, language, onPlay }: {
  text: string; language: string; onPlay?: () => void;
}) {
  const t = useTranslation();
  const stackPlayback = useWindowDimensions().fontScale >= 1.8;
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);

  const stop = useCallback(() => {
    request.current++;
    void pronunciationEngine.stop().catch((err) => console.warn('Не удалось остановить озвучивание:', err));
  }, []);

  useFocusEffect(useCallback(() => {
    setPlaying(false);
    return () => { stop(); };
  }, [stop]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { stop(); setPlaying(false); }
    });
    return () => { subscription.remove(); stop(); };
  }, [stop]);

  async function play() {
    const current = ++request.current;
    onPlay?.();
    setError(false);
    setPlaying(true);
    try {
      await pronunciationEngine.speak(text, language, {
        onStart: () => { if (current === request.current) setPlaying(true); },
        onDone: () => { if (current === request.current) setPlaying(false); },
        onError: () => { if (current === request.current) { setPlaying(false); setError(true); } },
      });
    } catch (err) {
      console.warn('Не удалось озвучить слово:', err);
      if (current === request.current) { setPlaying(false); setError(true); }
    }
  }

  return <View style={styles.container}>
    <View style={[styles.answerRow, stackPlayback && styles.stackedPlayback]}>
    <Text style={styles.answer} accessibilityLabel={text}>{text}</Text>
    <Pressable onPress={() => { void play(); }} accessibilityRole="button"
      accessibilityLabel={t("Hear pronunciation: {text}", { text })}
      accessibilityHint={t("Tap again to replay the word")}
      accessibilityState={{ busy: playing }}
      style={({ pressed }) => [styles.button, playing && styles.playing, pressed && styles.pressed]}>
      <Host matchContents pointerEvents="none"><Icon name={playing ? 'speaker.wave.3.fill' : 'speaker.wave.2'} size={22} color={colors.primaryDark} /></Host>
    </Pressable>
    </View>
    {error && <Text style={styles.error} accessibilityLiveRegion="polite">{t("Couldn’t play the word. Check that a voice is available and try again.")}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', maxWidth: '100%' },
  answerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs },
  stackedPlayback: { flexDirection: 'column', alignItems: 'center', gap: spacing.xs },
  answer: { color: colors.text, fontSize: fontSize.display, fontWeight: '800', flexShrink: 1, textAlign: 'center' },
  button: { width: 44, height: 44, borderRadius: radius.round, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger, marginTop: 8, lineHeight: 20 },
});
