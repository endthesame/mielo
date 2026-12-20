import { useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Host, Icon } from '@expo/ui';
import { useFocusEffect } from 'expo-router';
import { pronunciationEngine } from '../pronunciation';
import { colors } from '../theme';

export default function PronunciationButton({ text, language, onPlay, inline, displayText }: {
  text: string; language: string; onPlay?: () => void; inline?: boolean; displayText?: ReactNode;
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
    <View style={[styles.answerRow, inline && styles.inlineRow, inline && stackPlayback && styles.stackedPlayback]}>
    <Text style={[styles.answer, inline && styles.inlineAnswer]} accessibilityLabel={text}>{displayText ?? text}</Text>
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
  container: { alignItems: 'flex-start' },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  inlineRow: { width: '100%', justifyContent: 'space-between' },
  stackedPlayback: { flexDirection: 'column', alignItems: 'flex-start', gap: 8 },
  inlineAnswer: { fontSize: 20 },
  answer: { color: colors.primaryDark, fontSize: 27, fontWeight: '700', flexShrink: 1 },
  button: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { opacity: 0.7 },
  error: { color: colors.danger, marginTop: 8, lineHeight: 20 },
});
