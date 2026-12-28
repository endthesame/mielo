import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, spacing } from '../theme';

export default function EmptyCollection({ title, hint, illustration }: {
  title: string;
  hint: string;
  illustration?: ReactNode;
}) {
  return <View style={styles.container}>
    {illustration}
    <View style={styles.copy}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      <Text style={styles.hint}>{hint}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { alignItems: 'center', paddingVertical: spacing.lg * 2, gap: spacing.sm },
  copy: { gap: spacing.xxs },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', textAlign: 'center' },
  hint: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center' },
});
