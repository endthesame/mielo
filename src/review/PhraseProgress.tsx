import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import type { SpeechPart } from '../speech/speech-language';
import { colors, fontSize, radius, spacing } from '../theme';

const reveal = FadeIn.duration(150).reduceMotion(ReduceMotion.System);

export default function PhraseProgress({ parts, confirmed, listening }: {
  parts: readonly SpeechPart[]; confirmed: readonly number[]; listening: boolean;
}) {
  const t = useTranslation();
  const filled = new Set(confirmed);
  const status = listening ? t("{count} of {total} words recognized", { count: filled.size, total: parts.length })
    : t("Words in the answer: {total}", { total: parts.length });
  const revealed = confirmed.map((index) => parts[index].text).join(', ');
  return <View style={styles.parts} accessible accessibilityRole={listening ? "progressbar" : undefined}
    accessibilityLabel={revealed ? `${status}. ${revealed}` : status}
    accessibilityLiveRegion="polite">
    {parts.map(({ text, start }, index) => {
      const recognized = filled.has(index);
      return <View key={start} style={[styles.slot, recognized && styles.filled]}
        accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {recognized ? <Animated.Text entering={reveal} style={styles.word}>{text}</Animated.Text>
          : <View style={styles.dash} />}
      </View>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  parts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.xs, marginTop: spacing.xs },
  slot: { width: 92, minHeight: 44, maxWidth: '100%', flexShrink: 1, borderRadius: radius.input, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.muted, borderStyle: 'dashed', paddingVertical: 5, paddingHorizontal: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  filled: { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, borderStyle: 'solid' },
  word: { textAlign: 'center', color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
  dash: { height: 2, width: 12, backgroundColor: colors.muted, borderRadius: 1 },
});
