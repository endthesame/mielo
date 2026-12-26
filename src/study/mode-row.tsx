import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LibraryIcon } from '../decks/library-controls';
import { colors, fontSize, spacing } from '../theme';

export default function ModeRow({ title, icon, onPress, disabled, divider = true }: {
  title: string; icon: ComponentProps<typeof LibraryIcon>['name']; onPress: () => void; disabled?: boolean; divider?: boolean;
}) {
  return <View style={[styles.row, divider && styles.divider]}>
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      onPress={onPress} style={({ pressed }) => [styles.link, (pressed || disabled) && styles.dim]}>
      <View style={styles.tile}><LibraryIcon name={icon} size={16} /></View>
      <Text style={styles.title}>{title}</Text>
      <LibraryIcon name="chevron.right" size={13} color={colors.muted} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  link: { flex: 1, minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  tile: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  dim: { opacity: 0.55 },
});
