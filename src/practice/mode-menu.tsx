import { AppIcon } from '@/components/AppIcon';
import { Host, Picker } from '@expo/ui';
import ActionMenu from '../components/ActionMenu';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

type Props<T extends string> = {
  title: string;
  options: { key: T; label: string }[];
  value: T;
  onChange: (mode: T) => void;
  disabled?: boolean;
  allowsMode?: (mode: T) => boolean;
  inline?: boolean;
};

export default function ModeMenu<T extends string>({ title, options, value, onChange, disabled, allowsMode, inline }: Props<T>) {
  const label = options.find(option => option.key === value)?.label ?? title;
  const accessibilityLabel = [title, label].join(', ');
  const choices = options.filter(({ key }) => !allowsMode || allowsMode(key));
  const chevron = (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppIcon name="chevron.down" size={12} color={colors.primaryDark} />
    </View>
  );

  if (process.env.EXPO_OS === 'web') {
    return (
      <Host matchContents={{ vertical: true }} style={styles.webTrigger}>
        <Picker selectedValue={value} onValueChange={id => { const choice = choices.find(item => item.key === id); if (choice) onChange(choice.key); }} enabled={!disabled}
          accessibilityLabel={accessibilityLabel}>
          {choices.map(({ key, label: title }) => <Picker.Item key={key} label={title} value={key} />)}
        </Picker>
      </Host>
    );
  }

  const trigger = (
    <View accessible accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }} style={[inline ? styles.inlineTrigger : styles.trigger, disabled && styles.disabled]}>
      <Text style={styles.label}>{label}</Text>
      {chevron}
    </View>
  );

  if (disabled) return trigger;

  return (
    <ActionMenu label={accessibilityLabel} title={title} style={inline ? styles.inlineMenu : styles.menu}
      items={options.map(({ key, label: title }) => ({
        id: key,
        title,
        state: key === value ? 'on' : 'off',
        attributes: { disabled: allowsMode ? !allowsMode(key) : false },
      }))}
      onSelect={(id) => {
        const mode = options.find(({ key }) => key === id)?.key;
        if (mode && (!allowsMode || allowsMode(mode))) onChange(mode);
      }}>
      {trigger}
    </ActionMenu>
  );
}

const styles = StyleSheet.create({
  menu: { minHeight: 48, width: '100%' },
  inlineMenu: { maxWidth: '100%', minHeight: 44 },
  inlineTrigger: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingVertical: spacing.xxs },
  trigger: {
    minHeight: 48, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    backgroundColor: colors.surface, borderRadius: radius.button, borderWidth: 1, borderColor: colors.border,
  },
  webTrigger: { minHeight: 48, justifyContent: 'center' },
  label: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700', flexShrink: 1 },
  disabled: { opacity: 0.45 },
});
