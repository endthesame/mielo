import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text' | 'destructive';
  align?: 'center' | 'start';
  disabled?: boolean;
  busy?: boolean;
  badge?: { text: string; accessibilityLabel: string };
  style?: StyleProp<ViewStyle>;
};

export default function Button({ title, onPress, variant = 'primary', align = 'center', disabled = false, busy = false, badge, style }: Props) {
  const { fontScale } = useWindowDimensions();
  const stackBadge = fontScale >= 1.8;
  const inactive = disabled || busy;
  const label = <Text style={[styles.label, align === 'start' && styles.startLabel,
    variant === 'primary' ? styles.primaryText : variant === 'destructive' ? styles.dangerText : styles.otherText,
    badge && !stackBadge && styles.badgeLabel]}>{title}</Text>;
  return <Pressable accessibilityRole="button" accessibilityLabel={badge?.accessibilityLabel} accessibilityState={{ disabled: inactive, busy }}
    disabled={inactive} onPress={onPress} style={({ pressed }) => [styles.base, styles[variant], align === 'start' && styles.start, style, inactive && styles.disabled, pressed && styles.pressed]}>
    {badge ? <View style={[styles.badgedContent, stackBadge && styles.stackedBadge]}>
      {label}
      <Text style={styles.badge}>{badge.text}</Text>
    </View> : label}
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
  badgedContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stackedBadge: { flexDirection: 'column', alignItems: 'flex-start' },
  badgeLabel: { flex: 1 },
  badge: { color: colors.surface, backgroundColor: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700',
    fontVariant: ['tabular-nums'], borderRadius: radius.input, paddingHorizontal: spacing.xs, paddingVertical: 4 },
  disabled: { opacity: 0.45 }, pressed: { opacity: 0.7 },
});
