import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import Animated, { type CSSTransitionProperties, cubicBezier, FadeIn, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, spacing, studyCard } from '../theme';
import { nextCard } from './card-motion';
import SuccessMark from './success-mark';

const tint = {
  transitionProperty: ['backgroundColor', 'borderColor'],
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
  transitionDuration: 140,
} satisfies CSSTransitionProperties;

const reveal = FadeIn.duration(180).reduceMotion(ReduceMotion.System);

export default function QuestionCard({ children, result, label, advancing }: {
  advancing: boolean;
  children: ReactNode; label?: string; result?: 'correct' | 'incorrect';
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  return <Animated.View entering={advancing ? nextCard : undefined}
    style={[styles.card, !reduced && tint, result === 'correct' && styles.correct, result === 'incorrect' && styles.incorrect]}>
    {result && <Animated.View entering={reveal} style={styles.status}>
      {result === 'correct' && <SuccessMark />}
      <Text style={result === 'correct' ? styles.correctLabel : styles.incorrectLabel} accessibilityLiveRegion="polite">
        {label ?? t(result === 'correct' ? "Correct" : "Incorrect")}
      </Text>
    </Animated.View>}
    {children}
  </Animated.View>;
}

const styles = StyleSheet.create({
  card: { ...studyCard, minHeight: 196, justifyContent: 'center', alignItems: 'center', padding: spacing.lg, gap: spacing.xs },
  correct: { backgroundColor: colors.successCard, borderColor: colors.successBorder },
  incorrect: { backgroundColor: colors.missCard, borderColor: colors.missBorder },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  correctLabel: { color: colors.success, fontWeight: '700' },
  incorrectLabel: { color: colors.caution, fontWeight: '700' },
});
