import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text' | 'destructive';
  align?: 'center' | 'start';
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
};

export default function Button({ title, onPress, variant = 'primary', align = 'center', disabled = false, busy = false, style }: Props) {
  const inactive = disabled || busy;
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: inactive, busy }}
    disabled={inactive} onPress={onPress} style={({ pressed }) => [styles.base, styles[variant], align === 'start' && styles.start, style, inactive && styles.disabled, pressed && styles.pressed]}>
    <Text style={[styles.label, align === 'start' && styles.startLabel, variant === 'primary' ? styles.primaryText : variant === 'destructive' ? styles.dangerText : styles.otherText]}>{title}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { minHeight: 48, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.md, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: colors.primary, borderBottomWidth: 4, borderBottomColor: colors.primaryDark },
  secondary: { backgroundColor: colors.surface },
  text: { backgroundColor: 'transparent' },
  destructive: { backgroundColor: 'transparent' },
  label: { fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  start: { alignItems: 'stretch' },
  startLabel: { textAlign: 'auto' },
  primaryText: { color: colors.surface }, otherText: { color: colors.primaryDark },
  dangerText: { color: colors.danger },
  disabled: { opacity: 0.45 }, pressed: { opacity: 0.7 },
});
