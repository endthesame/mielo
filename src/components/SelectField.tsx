import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Host, Icon } from '@expo/ui';
import ActionMenu from './ActionMenu';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  label: string;
  disabled?: boolean;
  inset?: boolean;
} & (
  | { selected: string; onPress: () => void }
  | { value: string; options: { value: string; label: string }[]; onChange: (value: string) => void }
);

export default function SelectField(props: Props) {
  const { label, disabled, inset } = props;
  const selected = 'selected' in props ? props.selected : props.options.find(item => item.value === props.value)?.label;
  const content = <>
    <Text style={styles.label}>{selected}</Text>
    <Host matchContents pointerEvents="none" accessibilityElementsHidden>
      <Icon name="chevron.up.chevron.down" size={14} color={colors.primaryDark} />
    </Host>
  </>;
  const style = [styles.field, inset && styles.inset, disabled && styles.dimmed];
  const accessibility = { accessible: true, accessibilityRole: 'button' as const, accessibilityLabel: label,
    accessibilityValue: { text: selected }, accessibilityState: { disabled } };
  if ('onPress' in props) return <Pressable {...accessibility} disabled={disabled} onPress={props.onPress}
    style={({ pressed }) => [style, pressed && styles.dimmed]}>{content}</Pressable>;

  const trigger = <View {...accessibility} style={style}>{content}</View>;
  if (disabled) return trigger;
  return <ActionMenu label={selected ? `${label}, ${selected}` : label} style={styles.menu}
    items={props.options.map((option, index) => ({
      id: String(index), title: option.label, state: option.value === props.value ? 'on' : 'off',
    }))} onSelect={id => props.onChange(props.options[Number(id)].value)}>
    {trigger}
  </ActionMenu>;
}

const styles = StyleSheet.create({
  menu: { minHeight: 48, width: '100%' },
  field: { minHeight: 48, width: '100%', padding: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radius.input, borderColor: colors.border, borderWidth: 1,
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inset: { backgroundColor: colors.background },
  label: { flex: 1, color: colors.text, fontSize: fontSize.body },
  dimmed: { opacity: 0.55 },
});
