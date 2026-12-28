import { StyleSheet, Switch, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '../theme';

export default function SettingsToggle({ label, stacked, hint, ...props }: {
  label: string; stacked: boolean; hint?: string; value: boolean; disabled: boolean; onValueChange: (value: boolean) => void;
}) {
  return <View style={[styles.toggle, stacked && styles.stackedToggle]}>
    <Text style={[styles.toggleText, !stacked && styles.inlineToggleText]} accessibilityElementsHidden
      importantForAccessibility="no">{label}</Text>
    <Switch style={styles.toggleSwitch} accessibilityLabel={label} accessibilityHint={hint} hitSlop={{ top: 7, bottom: 7 }}
      trackColor={{ true: colors.primary }} {...props} />
  </View>;
}

const styles = StyleSheet.create({
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 44 },
  stackedToggle: { flexDirection: 'column', justifyContent: 'flex-start', alignItems: 'flex-start' },
  toggleText: { color: colors.text, fontSize: fontSize.body },
  toggleSwitch: { alignSelf: 'auto' },
  inlineToggleText: { flexShrink: 1 },
});
