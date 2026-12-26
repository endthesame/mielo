import { StyleSheet, Text, View, type DimensionValue } from 'react-native';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';

const fillTransition = LinearTransition.duration(150).reduceMotion(ReduceMotion.System);

export default function SessionProgress({ current, total }: { current: number; total: number }) {
  const t = useTranslation();
  const label = t("Card {count} of {total}", { count: current, total });
  const width: DimensionValue = `${current / total * 100}%`;
  return <View style={styles.progress} accessible accessibilityRole="progressbar"
    accessibilityLabel={label} accessibilityValue={{ min: 0, max: total, now: current }}>
    <View style={styles.track}>
      <Animated.View layout={fillTransition} style={[styles.fill, { width }]} />
    </View>
    <Text style={styles.label}>{current} / {total}</Text>
  </View>;
}

const styles = StyleSheet.create({
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  label: { color: colors.muted, fontSize: fontSize.caption, fontVariant: ['tabular-nums'] },
  track: { flex: 1, height: 6, backgroundColor: colors.progressTrack, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary, borderRadius: 3 },
});
