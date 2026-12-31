import { Sheet } from '../components/Sheet';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import SelectField from '../components/SelectField';
import { SelectionMark } from '@/components/SelectionMark';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';
import { languages } from './languages';
import { translationLanguageName } from './translation-preference';

type Props = {
  value: string;
  learning?: boolean;
  systemLabel?: string;
  disabled?: boolean;
  onChange: (value: string) => void;
};

export default function LanguagePicker({ value, learning, systemLabel, disabled, onChange }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const label = learning ? t('Language to learn') : t('Translation language');
  const options = useMemo(() => {
    const codes = new Set(languages.map(item => item.code));
    if (!learning) { codes.add('zh-Hans'); codes.add('zh-Hant'); }
    if (!learning && value && value !== 'system') codes.add(value);
    const choices = [...codes].map(code => ({ code, name: translationLanguageName(code, locale) }))
      .sort((left, right) => left.name.localeCompare(right.name, locale));
    if (learning) choices.push({ code: 'other', name: t('Other language (enter code)') });
    return systemLabel ? [{ code: 'system', name: systemLabel }, ...choices] : choices;
  }, [value, locale, systemLabel, learning, t]);
  const selected = options.find(item => item.code === value)?.name ?? t('Choose a language');
  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = options.filter(item => `${item.name} ${item.code}`.toLocaleLowerCase(locale).includes(needle));

  return <>
    <SelectField label={label} selected={selected} disabled={disabled} inset={!!systemLabel}
      onPress={() => { setQuery(''); setOpen(true); }} />
    {open && <Sheet title={label} onClose={() => setOpen(false)}>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('Search languages')}
        placeholder={t('Search languages')} placeholderTextColor={colors.muted} style={styles.search}
        autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" />
      <FlatList data={visible} keyExtractor={item => item.code} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive"
        contentContainerStyle={styles.list}
        ListEmptyComponent={<Text style={styles.empty}>{t('No matches.')}</Text>}
        renderItem={({ item }) => <Pressable accessibilityRole="radio" accessibilityState={{ checked: item.code === value }}
          onPress={() => { setOpen(false); onChange(item.code); }}
          style={({ pressed }) => [styles.row, pressed && styles.dimmed]}>
          <Text style={styles.label}>{item.name}</Text>
          <SelectionMark checked={item.code === value} radio />
        </Pressable>} />
    </Sheet>}
  </>;
}

const styles = StyleSheet.create({
  label: { flex: 1, color: colors.text, fontSize: fontSize.body },
  dimmed: { opacity: 0.6 },
  search: { marginTop: spacing.md, marginHorizontal: spacing.screen, marginBottom: spacing.xs, minHeight: 48,
    borderRadius: radius.input, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border,
    padding: spacing.sm, color: colors.text, fontSize: fontSize.body },
  list: { paddingHorizontal: spacing.screen, paddingBottom: spacing.md },
  row: { minHeight: 48, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center',
    gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  empty: { color: colors.muted, fontSize: fontSize.body, paddingVertical: spacing.sm },
});
