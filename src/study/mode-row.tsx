import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LibraryIcon } from '../decks/library-controls';
import { colors, fontSize, spacing } from '../theme';

export const modeIconSize = 38;

export default function ModeRow({ title, icon, onPress, disabled, divider = true }: {
  title: string; icon: ComponentProps<typeof LibraryIcon>['name']; onPress: () => void; disabled?: boolean; divider?: boolean;
}) {
  return <View style={[styles.row, divider && styles.divider]}>
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      onPress={onPress} style={({ pressed }) => [styles.link, !divider && styles.withMenu, (pressed || disabled) && styles.dim]}>
      <View style={[styles.tile, icon === 'text.alignleft' && styles.cloze, icon === 'square.grid.2x2' && styles.quiz]}><LibraryIcon name={icon} size={18} /></View>
      <Text style={styles.title}>{title}</Text>
      <LibraryIcon name="chevron.right" size={13} color={colors.muted} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  link: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  withMenu: { minHeight: 48, paddingBottom: 0 },
  tile: { width: modeIconSize, height: modeIconSize, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  quiz: { backgroundColor: '#DAE6EC' },
  cloze: { backgroundColor: colors.peach },
  dim: { opacity: 0.55 },
});
