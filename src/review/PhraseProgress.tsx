import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import { heardPartIndexes } from '../speech/phrase-progress';
import type { SpeechPart } from '../speech/speech-language';
import { colors, fontSize, spacing } from '../theme';

export default function PhraseProgress({ parts, language, transcript }: {
  parts: readonly SpeechPart[]; language: string; transcript: string;
}) {
  const t = useTranslation();
  const [confirmed, setConfirmed] = useState<ReadonlySet<number>>(() => new Set());
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const candidates = useMemo(() => heardPartIndexes(parts, transcript, language), [parts, transcript, language]);

  useEffect(() => {
    const active = new Set(candidates.filter((index) => !confirmed.has(index)));
    for (const [index, timer] of timers.current) {
      if (!active.has(index)) {
        clearTimeout(timer);
        timers.current.delete(index);
      }
    }
    for (const index of active) {
      if (timers.current.has(index)) continue;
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

  const status = t("{count} of {total} words recognized", { count: confirmed.size, total: parts.length });
  const revealed = parts.filter((_, index) => confirmed.has(index)).map(({ text }) => text).join(', ');
  return <View style={styles.container} accessible accessibilityRole="progressbar"
    accessibilityLabel={revealed ? `${status}. ${revealed}` : status}
    accessibilityValue={{ min: 0, max: parts.length, now: confirmed.size }}>
    <View style={styles.parts} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {parts.map(({ text, start }, index) => {
        const filled = confirmed.has(index);
        return <View key={start} style={[styles.slot, filled && styles.filled]}>
          <Text style={[styles.word, !filled && styles.hidden]}>{text}</Text>
          {!filled && <View style={styles.placeholder}><View style={styles.dash} /></View>}
        </View>;
      })}
    </View>
    <Text style={styles.status} accessibilityLiveRegion="polite">{status}</Text>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  status: { color: colors.muted, fontSize: fontSize.caption, fontVariant: ['tabular-nums'] },
  parts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  slot: { minWidth: 42, maxWidth: '100%', flexShrink: 1, borderRadius: 8, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: 6, paddingHorizontal: spacing.xs, alignItems: 'center' },
  filled: { backgroundColor: colors.softBlue, borderColor: colors.softBlue },
  word: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
  hidden: { opacity: 0 },
  placeholder: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' },
  dash: { height: 2, width: 14, backgroundColor: colors.muted, borderRadius: 1 },
});
