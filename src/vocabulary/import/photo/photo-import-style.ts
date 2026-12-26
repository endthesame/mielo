import { StyleSheet } from 'react-native';
import { colors, fontSize, spacing } from '../../../theme';

export const photoImportStyle = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.5 },
  hint: { color: colors.muted, fontSize: fontSize.body, lineHeight: 23 },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border, paddingHorizontal: spacing.screen, paddingVertical: spacing.xs, gap: spacing.xxs },
});
