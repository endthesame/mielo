import { StyleSheet, View } from 'react-native';
import EmptyCollection from '../components/EmptyCollection';
import { useTranslation } from '../i18n/use-translation';
import { colors, spacing } from '../theme';

export default function EmptyFolder() {
  const t = useTranslation();
  return <EmptyCollection title={t("This folder is empty")} hint={t("Tap + to add a deck.")} illustration={
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.art}>
      <View style={styles.tab} />
      <View style={styles.back} />
      <View style={styles.card}>
        <View style={styles.line} />
        <View style={[styles.line, styles.shortLine]} />
      </View>
      <View style={styles.front} />
    </View>
  } />;
}

const styles = StyleSheet.create({
  art: { width: 108, height: 84 },
  tab: { position: 'absolute', top: 24, left: 10, width: 36, height: 18,
    borderTopLeftRadius: 7, borderTopRightRadius: 10, backgroundColor: colors.progressTrack },
  back: { position: 'absolute', top: 32, left: 10, right: 10, height: 45,
    borderRadius: 10, borderTopLeftRadius: 0, backgroundColor: colors.progressTrack },
  card: { position: 'absolute', top: 7, left: 34, width: 47, height: 59,
    backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 8,
    paddingHorizontal: spacing.xs, paddingTop: spacing.sm, gap: spacing.xxs, transform: [{ rotate: '10deg' }] },
  line: { height: 2, borderRadius: 1, width: 20, backgroundColor: colors.border },
  shortLine: { width: 13 },
  front: { position: 'absolute', top: 45, left: 9, right: 9, bottom: 6,
    borderRadius: 9, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.primarySoft },
});
