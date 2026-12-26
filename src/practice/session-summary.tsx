import { StyleSheet, Text, View } from 'react-native';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing, studyCard } from '../theme';
import SuccessMark from './success-mark';

export default function SessionSummary({ title, completed, correct }: {
  title: string; completed: number; correct?: number;
}) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const total = completed.toLocaleString(locale);
  const label = correct === undefined ? t("Cards reviewed: {total}", { total })
    : t("Correct: {count} of {total}", { count: correct.toLocaleString(locale), total });
  return <View style={styles.panel}>
    <SuccessMark large />
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    <Text style={styles.stat}>{label}</Text>
  </View>;
}

const styles = StyleSheet.create({
  panel: { ...studyCard, padding: spacing.screen, alignItems: 'center', gap: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.title, fontWeight: '800', textAlign: 'center' },
  stat: { color: colors.muted, fontSize: fontSize.body, textAlign: 'center', fontVariant: ['tabular-nums'] },
});
