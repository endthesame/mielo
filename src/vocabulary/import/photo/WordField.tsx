import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';

export const candidateIssues = {
  deck: 'Already in this deck',
  draft: 'Already in the draft',
  duplicate: 'Already selected',
  empty: 'Enter a word or phrase.',
  language: 'Enter a Korean word or phrase.',
} as const;

type Props = {
  item: { text: string; checked: boolean; issue?: keyof typeof candidateIssues };
  index: number;
  first: boolean;
  last: boolean;
  onChange: (patch: { text?: string; selected?: boolean }) => void;
  children: ReactNode;
};

export default function WordField({ item, index, first, last, onChange, children }: Props) {
  const t = useTranslation();
  return <View style={[styles.row, first && styles.first, last && styles.last]}>
    <Pressable accessibilityRole="checkbox" disabled={!!item.issue}
      accessibilityState={{ checked: item.checked, disabled: !!item.issue }}
      accessibilityLabel={item.text || t("Row {value}", { value: index + 1 })}
      onPress={() => onChange({ selected: !item.checked })}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
      <View style={[styles.box, item.checked && styles.checked]}>
        {item.checked && <Text allowFontScaling={false} style={styles.tick}>✓</Text>}
      </View>
    </Pressable>
    <View style={styles.field}>
      <TextInput multiline scrollEnabled={false} autoCorrect={false} value={item.text}
        accessibilityLabel={t("Row {value}", { value: index + 1 })} style={[styles.input, item.issue && styles.inactiveWord]}
        onChangeText={text => onChange({ text })} />
      {item.issue && <Text style={styles.warning}>{t(candidateIssues[item.issue])}</Text>}
      {children}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  warning: { fontSize: fontSize.caption, color: colors.caution },
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: spacing.xs,
    borderColor: colors.border, borderWidth: 1, borderBottomWidth: 0, backgroundColor: colors.surface },
  first: { borderTopLeftRadius: radius.input, borderTopRightRadius: radius.input },
  last: { borderBottomWidth: 1, borderBottomLeftRadius: radius.input, borderBottomRightRadius: radius.input },
  target: { width: 44, height: 48, justifyContent: 'center', alignItems: 'center' },
  box: { width: 20, height: 20, borderWidth: 1, borderColor: colors.muted, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: colors.surface, fontSize: fontSize.body, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  field: { flex: 1, paddingRight: spacing.xs, paddingBottom: spacing.xxs },
  input: { fontSize: fontSize.body, fontWeight: '600', color: colors.text, minHeight: 48, paddingVertical: spacing.sm },
  inactiveWord: { color: colors.muted },
});
