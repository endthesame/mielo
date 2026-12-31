import type { ComponentProps, ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import { colors, fontSize, spacing } from '../theme';

const modeIconSize = 38;

export default function ModeRow({ title, icon, onPress, disabled, children }: {
  title: string; icon: ComponentProps<typeof AppIcon>['name']; onPress: () => void; disabled?: boolean; children?: ReactNode;
}) {
  return <View style={styles.row}>
    <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
      onPress={onPress} style={({ pressed }) => [styles.link, !!children && styles.withMenu, (pressed || disabled) && styles.dim]}>
      <View style={[styles.tile, icon === 'text.alignleft' && styles.cloze, icon === 'square.grid.2x2' && styles.quiz]}><AppIcon name={icon} size={18} /></View>
      <Text style={styles.title}>{title}</Text>
      <AppIcon name="chevron.right" size={13} color={colors.muted} />
    </Pressable>
    {children && <View style={styles.menu}>{children}</View>}
  </View>;
}

const styles = StyleSheet.create({
  menu: { paddingStart: modeIconSize + spacing.sm, alignItems: 'flex-start' },
  row: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  link: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  withMenu: { minHeight: 48, paddingBottom: 0 },
  tile: { width: modeIconSize, height: modeIconSize, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  quiz: { backgroundColor: '#DAE6EC' },
  cloze: { backgroundColor: colors.peach },
  dim: { opacity: 0.55 },
});
