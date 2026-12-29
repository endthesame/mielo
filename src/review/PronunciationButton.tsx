import { useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import CardHeadline from './CardHeadline';
import { Host, Icon } from '@expo/ui';
import { useFocusEffect } from 'expo-router';
import { pronunciationEngine } from '../pronunciation';
import { colors, fontSize, radius, spacing } from '../theme';

export default function PronunciationButton({ text, language, onPlay, children }: {
  text: string; language: string; onPlay?: () => void; children?: ReactNode;
}) {
  const t = useTranslation();
  const sentence = children != null;
  const { fontScale, width } = useWindowDimensions();
  const compact = fontScale >= 1.5 || width < 360;
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const request = useRef(0);
  const active = useRef(false);

  const stop = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    request.current++;
    void pronunciationEngine.stop().catch((err) => console.warn('Could not stop playback:', err));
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
    active.current = true;
    setPlaying(true);
    function finish(failed = false) {
      if (current !== request.current) return;
      active.current = false;
      setPlaying(false);
      setError(failed);
    }
    try {
      await pronunciationEngine.speak(text, language, {
        onStart: () => { if (current === request.current) setPlaying(true); },
        onDone: () => finish(),
        onError: () => finish(true),
      });
    } catch (err) {
      console.warn('Could not play pronunciation:', err);
      finish(true);
    }
  }

  const button = <Pressable onPress={() => { void play(); }} accessibilityRole="button"
    accessibilityLabel={t(sentence ? "Hear example: {text}" : "Hear pronunciation: {text}", { text })}
    accessibilityHint={sentence ? undefined : t("Tap again to replay the word")}
    accessibilityState={{ busy: playing }}
    style={({ pressed }) => [styles.button, playing && styles.playing, pressed && styles.pressed]}>
    <Host matchContents pointerEvents="none">
      <Icon name={playing ? 'speaker.wave.3.fill' : 'speaker.wave.2'} size={sentence ? 17 : 20} color={colors.primaryDark} />
    </Host>
  </Pressable>;
  return <View style={styles.container}>
    <View style={[styles.row, compact && styles.compact]}>
      <View style={styles.copy}>{children ?? <CardHeadline text={text} />}</View>
      {button}
    </View>
    {error && <Text style={styles.error} accessibilityLiveRegion="polite">{t(sentence
      ? "Couldn’t play the example." : "Couldn’t play the word. Check that a voice is available and try again.")}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { alignSelf: 'stretch' },
  // Equal space on both sides keeps the text centered independently of the speaker.
  row: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -spacing.sm, paddingLeft: 44 },
  compact: { paddingLeft: spacing.sm },
  copy: { flex: 1 },
  button: { width: 44, height: 44, borderRadius: radius.round, alignItems: 'center', justifyContent: 'center' },
  playing: { backgroundColor: colors.peach },
  pressed: { backgroundColor: colors.primarySoft },
  error: { color: colors.danger, marginTop: spacing.xs, fontSize: fontSize.caption, textAlign: 'center' },
});
