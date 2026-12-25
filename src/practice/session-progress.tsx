import { StyleSheet, Text, View, type DimensionValue } from 'react-native';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';

const fillTransition = LinearTransition.duration(150).reduceMotion(ReduceMotion.System);

export default function SessionProgress({ completed, total }: { completed: number; total: number }) {
  const t = useTranslation();
  const label = t("Completed {count} of {total}", { count: completed, total });
  const width: DimensionValue = `${completed / total * 100}%`;
  return <View style={styles.progress} accessible accessibilityRole="progressbar"
    accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: completed }}>
    <Text style={styles.label}>{label}</Text>
    <View style={styles.track}>
      <Animated.View layout={fillTransition} style={[styles.fill, { width }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  progress: { gap: spacing.xs },
  label: { color: colors.muted, fontSize: fontSize.caption, fontVariant: ['tabular-nums'] },
  track: { height: 6, backgroundColor: colors.border, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
});
