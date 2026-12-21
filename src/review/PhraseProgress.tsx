import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { heardPartIndexes } from '../speech/phrase-progress';
import type { SpeechPart } from '../speech/speech-language';
import { colors, fontSize, radius, spacing } from '../theme';

const reveal = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

export default function PhraseProgress({ parts, language, transcript, listening }: {
  parts: readonly SpeechPart[]; language: string; transcript: string; listening: boolean;
}) {
  const t = useTranslation();
  const [confirmed, setConfirmed] = useState<ReadonlySet<number>>(() => new Set());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const candidates = useMemo(() => new Set(listening ? heardPartIndexes(parts, transcript, language) : []),
    [listening, parts, transcript, language]);
  const filled = [...confirmed].filter((index) => candidates.has(index));

  useEffect(() => {
    if ([...confirmed].some((index) => !candidates.has(index))) {
      setConfirmed((previous) => new Set([...previous].filter((index) => candidates.has(index))));
    }
    for (const [index, timer] of timers.current) {
      if (!candidates.has(index)) {
        clearTimeout(timer);
        timers.current.delete(index);
      }
    }
    for (const index of candidates) {
      if (confirmed.has(index) || timers.current.has(index)) continue;
      const timer = setTimeout(() => {
        timers.current.delete(index);
        setConfirmed((previous) => new Set([...previous, index]));
      }, 350);
      timers.current.set(index, timer);
    }
  }, [candidates, confirmed]);

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of pending.values()) clearTimeout(timer);
      pending.clear();
    };
  }, []);

  const status = listening ? t("{count} of {total} words recognized", { count: filled.length, total: parts.length })
    : t("Words in the answer: {total}", { total: parts.length });
  const revealed = filled.map((index) => parts[index].text).join(', ');
  return <View style={styles.parts} accessible accessibilityRole={listening ? "progressbar" : undefined}
    accessibilityLabel={revealed ? `${status}. ${revealed}` : status}
    accessibilityLiveRegion="polite">
    {parts.map(({ text, start }, index) => {
      const recognized = filled.includes(index);
      return <View key={start} style={[styles.slot, candidates.has(index) && styles.active, recognized && styles.filled]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {recognized ? <Animated.Text entering={reveal} style={styles.word}>{text}</Animated.Text>
          : <View style={[styles.dash, candidates.has(index) && styles.activeDash]} />}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  slot: { minWidth: 40, minHeight: 34, maxWidth: '100%', flexShrink: 1, borderRadius: radius.button, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, paddingVertical: 5, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: colors.peach, borderColor: colors.caution },
  filled: { backgroundColor: colors.softBlue, borderColor: colors.softBlue },
  word: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
  dash: { height: 2, width: 12, backgroundColor: colors.muted, borderRadius: 1 },
  activeDash: { backgroundColor: colors.caution },
});
