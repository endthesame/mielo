import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, spacing, studyCard } from '../theme';
import SuccessMark from './success-mark';

const reveal = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

export default function QuestionCard({ children, result }: {
  children: ReactNode; result?: 'correct' | 'incorrect';
}) {
  const t = useTranslation();
  return <View style={[styles.card, result === 'correct' && styles.correct, result === 'incorrect' && styles.incorrect]}>
    {result && <Animated.View entering={reveal} style={styles.status}>
      {result === 'correct' && <SuccessMark />}
      <Text style={result === 'correct' ? styles.correctLabel : styles.incorrectLabel} accessibilityLiveRegion="polite">
        {t(result === 'correct' ? "Correct" : "Incorrect")}
      </Text>
    </Animated.View>}
    {children}
  </View>;
}

const styles = StyleSheet.create({
  card: { ...studyCard, minHeight: 180, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, gap: spacing.xs },
  correct: { backgroundColor: colors.successCard, borderColor: colors.successBorder },
  incorrect: { backgroundColor: colors.missCard, borderColor: colors.missBorder },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  correctLabel: { color: colors.success, fontWeight: '700' },
  incorrectLabel: { color: colors.caution, fontWeight: '700' },
});
