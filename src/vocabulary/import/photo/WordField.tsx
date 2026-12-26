import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';

const issues = {
  deck: 'Already in this deck',
  draft: 'Already in the draft',
  duplicate: 'Already selected',
  language: 'Enter a Korean word or phrase.',
} as const;

type Props = {
  item: { text: string; checked: boolean; issue?: keyof typeof issues };
  index: number;
  disabled?: boolean;
  onChange: (patch: { text?: string; selected?: boolean }) => void;
  children: ReactNode;
};

export default function WordField({ item, index, disabled = false, onChange, children }: Props) {
  const t = useTranslation();
  return <View style={styles.row}>
    <Pressable accessibilityRole="checkbox" disabled={disabled || !!item.issue}
      accessibilityState={{ checked: item.checked, disabled: disabled || !!item.issue }}
      accessibilityLabel={item.text || t("Row {value}", { value: index + 1 })}
      onPress={() => onChange({ selected: !item.checked })}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
      <View style={[styles.box, item.checked && styles.checked]}>
        {item.checked && <Text allowFontScaling={false} style={styles.tick}>✓</Text>}
      </View>
    </Pressable>
    <View style={styles.field}>
      <TextInput editable={!disabled} multiline scrollEnabled={false} autoCorrect={false} value={item.text}
        accessibilityLabel={t("Row {value}", { value: index + 1 })} style={styles.input}
        onChangeText={text => onChange({ text })} />
      {item.issue && <Text style={styles.warning}>{t(issues[item.issue])}</Text>}
      {children}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  warning: { fontSize: fontSize.caption, color: colors.caution },
  row: { flexDirection: 'row', paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  target: { width: 44, height: 48, justifyContent: 'center' },
  box: { width: 24, height: 24, borderWidth: 1, borderColor: colors.muted, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  tick: { color: colors.surface, fontSize: fontSize.body, fontWeight: '700' },
  pressed: { opacity: 0.6 },
  field: { flex: 1, gap: spacing.xxs },
  input: { fontSize: fontSize.body, color: colors.text, minHeight: 48, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input },
});
