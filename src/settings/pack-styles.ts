import { StyleSheet } from 'react-native';
import { colors, spacing } from '../theme';

export const packStyles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heading: { flex: 1 },
  group: { paddingVertical: 0, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingVertical: spacing.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  details: { flex: 1, gap: spacing.xxs },
  title: { fontWeight: '600' },
  addTitle: { color: colors.primaryDark, fontWeight: '600' },
  dimmed: { opacity: 0.5 },
  empty: { paddingVertical: spacing.md },
});
