import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme';
import ActionMenu from './ActionMenu';
import Button from './Button';
import { Sheet } from './Sheet';
import { AppIcon } from './AppIcon';

export const prominentMenuSize = 56;

type Action = { label: string; run: () => void; destructive?: boolean; disabled?: boolean };

export function IconMenu({ label, icon, actions, disabled, prominent }: {
  label: string; icon: Parameters<typeof AppIcon>[0]['name']; actions: Action[]; disabled?: boolean; prominent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const accessibility = { accessible: true, accessibilityRole: 'button' as const, accessibilityLabel: label };
  const glyph = <AppIcon name={icon} color={prominent ? colors.surface : undefined} size={prominent ? 24 : 20} />;
  if (disabled) return <View {...accessibility} accessibilityState={{ disabled: true }} style={[styles.iconButton, prominent && styles.prominent, styles.pressed]}>{glyph}</View>;
  if (process.env.EXPO_OS === 'web') return <>
    <Pressable {...accessibility} onPress={() => setOpen(true)} style={({ pressed }) => [styles.iconButton, prominent && styles.prominent, pressed && styles.pressed]}>{glyph}</Pressable>
    {open && <Sheet title={label} onClose={() => setOpen(false)}>
      {actions.map((action) => <Button key={action.label} title={action.label} disabled={action.disabled}
        variant={action.destructive ? 'destructive' : 'secondary'} onPress={() => { setOpen(false); action.run(); }} />)}
    </Sheet>}
  </>;
  return <ActionMenu label={label} items={actions.map((action, index) => ({
    id: String(index), title: action.label, attributes: { destructive: action.destructive, disabled: action.disabled },
  }))} onSelect={(id) => actions[Number(id)]?.run()}>
    <View {...accessibility} style={[styles.iconButton, prominent && styles.prominent]}>{glyph}</View>
  </ActionMenu>;
}

const styles = StyleSheet.create({
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  prominent: { width: prominentMenuSize, height: prominentMenuSize, borderRadius: radius.round, backgroundColor: colors.primary },
  pressed: { opacity: 0.6 },
});
