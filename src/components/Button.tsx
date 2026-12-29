import { Pressable, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  title: string;
  accessibilityLabel?: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'text' | 'destructive';
  align?: 'center' | 'start';
  disabled?: boolean;
  busy?: boolean;
  expanded?: boolean;
  badge?: { text: string; accessibilityLabel: string };
  style?: StyleProp<ViewStyle>;
};

export default function Button({ title, accessibilityLabel, onPress, variant = 'primary', align = 'center', disabled = false, busy = false, expanded, badge, style }: Props) {
  const { fontScale } = useWindowDimensions();
  const stackBadge = fontScale >= 1.8;
  const inactive = disabled || busy;
  const primary = variant === 'primary';
  const offset = useSharedValue(1);
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ scale: offset.get() }] }));
  function moveFace(y: number) {
    if (primary) offset.set(withTiming(y, { duration: 100, reduceMotion: ReduceMotion.System }));
  }
  const label = <Text style={[styles.label, align === 'start' && styles.startLabel,
    variant === 'primary' ? styles.primaryText : variant === 'destructive' ? styles.dangerText : styles.otherText,
    badge && !stackBadge && styles.badgeLabel]}>{title}</Text>;
  const content = badge ? <View style={[styles.badgedContent, stackBadge && styles.stackedBadge]}>
    {label}
    <Text style={styles.badge}>{badge.text}</Text>
  </View> : label;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? badge?.accessibilityLabel} accessibilityState={{ disabled: inactive, busy, expanded }}
    disabled={inactive} onPress={onPress} onPressIn={() => moveFace(0.98)} onPressOut={() => moveFace(1)}
    style={({ pressed }) => [primary ? styles.primary : styles.base, !primary && styles[variant],
      !primary && align === 'start' && styles.start, variant === 'text' && styles.textInset, style, inactive && styles.disabled, pressed && !primary && styles.pressed]}>
    {primary ? <Animated.View pointerEvents="none" style={[styles.base, styles.primaryFace, align === 'start' && styles.start, faceStyle]}>
      {content}
    </Animated.View> : content}
  </Pressable>;
}

const styles = StyleSheet.create({
  base: { minHeight: 48, borderRadius: radius.button, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  primary: { borderRadius: radius.button, justifyContent: 'center' },
  primaryFace: { backgroundColor: colors.primary },
  secondary: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 },
  text: { backgroundColor: 'transparent' },
  textInset: { paddingHorizontal: spacing.xs },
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
