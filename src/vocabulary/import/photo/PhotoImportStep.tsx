import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, radius, spacing } from '../../../theme';

export default function PhotoImportStep({ step }: { step: 1 | 2 | 3 }) {
  const t = useTranslation();
  return <View accessible accessibilityLabel={t("Step {step} of 3", { step })} style={styles.track}>
    {[1, 2, 3].map(index => <View key={index} style={[styles.segment, index <= step && styles.reached]} />)}
  </View>;
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: spacing.xxs, paddingVertical: spacing.xxs },
  segment: { flex: 1, height: 4, borderRadius: radius.round, backgroundColor: colors.progressTrack },
  reached: { backgroundColor: colors.primary },
});
