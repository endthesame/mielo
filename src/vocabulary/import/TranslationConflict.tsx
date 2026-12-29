import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SelectionMark } from '../../decks/library-controls';
import { useTranslation } from '../../i18n/use-translation';
import { colors, fontSize, spacing } from '../../theme';
import type { ImportRow } from './import-row';

type Props = {
  row?: ImportRow;
  previous: string;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
};

export default function TranslationConflict({ row, previous, selected, disabled, onToggle }: Props) {
  const t = useTranslation();
  return <View style={styles.container}>
    {row && <Text style={styles.title}>{t('Row {value}', { value: row.line })} · {row.text} — {row.translation}</Text>}
    <Text style={styles.note}>{t('Another translation: {translation}', { translation: previous })}</Text>
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected, disabled }}
      disabled={disabled} onPress={onToggle} style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}>
      <SelectionMark checked={selected} />
      <Text style={styles.label}>{t('Add separately')}</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  container: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: spacing.sm },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', marginBottom: spacing.xxs },
  note: { color: colors.muted, fontSize: fontSize.caption },
  action: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  label: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600', flexShrink: 1 },
});
