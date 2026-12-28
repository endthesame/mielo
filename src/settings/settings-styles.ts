import { StyleSheet } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

export const settingsStyles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.screen },
  section: { gap: spacing.xs },
  heading: { color: colors.text, fontSize: 18, letterSpacing: -0.3, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.button, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
