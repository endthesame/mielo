import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { Sheet } from '../components/Sheet';
import { deckRepository } from '../database/deck-repository';
import { AppIcon } from '@/components/AppIcon';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { languageCode } from '../languages/language-code';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatMegabytes } from '../utils/download-size';

type Props<T> = {
  title?: string;
  options: T[];
  onSelect: (option: T) => void;
  onClose: () => void;
};

export default function LanguagePackSheet<T extends { code: string; bytes: number }>({ options, onSelect, onClose, title }: Props<T>) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const [query, setQuery] = useState('');
  const [studied, setStudied] = useState(new Set<string>());
  useEffect(() => {
    let open = true;
    void deckRepository.list().then(decks => {
      if (open) setStudied(new Set(decks.map(deck => languageCode(deck.targetLanguage))));
    }).catch(() => { /* Keep alphabetical order if the library is unavailable. */ });
    return () => { open = false; };
  }, []);
  const languages = useMemo(() => options.map(option => ({ ...option, name: languageName(option.code, locale) }))
    .sort((a, b) => Number(studied.has(b.code)) - Number(studied.has(a.code)) || a.name.localeCompare(b.name, locale)),
  [options, locale, studied]);
  const needle = query.trim().toLocaleLowerCase(locale);
  const visible = languages.filter(item => `${item.name} ${item.code}`.toLocaleLowerCase(locale).includes(needle));

  return <Sheet title={title ?? t('Add language')} onClose={onClose} closeLabel={t('Close')}>
    {options.length > 5 && <TextInput value={query} onChangeText={setQuery} accessibilityLabel={t('Search languages')}
      placeholder={t('Search languages')} placeholderTextColor={colors.muted} style={styles.search}
      autoCapitalize="none" autoCorrect={false} clearButtonMode="while-editing" />}
    <FlatList data={visible} keyExtractor={item => item.code} keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" contentContainerStyle={styles.list}
      ListEmptyComponent={<Text style={styles.caption}>{t('No matches.')}</Text>}
      renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => onSelect(item)}
        style={({ pressed }) => [styles.row, pressed && styles.dimmed]}>
        <Text style={styles.name}>{item.name}</Text>
        <Text style={styles.caption}>{formatMegabytes(item.bytes)}</Text>
        <AppIcon name="arrow.down.circle" />
      </Pressable>} />
  </Sheet>;
}

const styles = StyleSheet.create({
  search: { marginTop: spacing.md, marginHorizontal: spacing.screen, marginBottom: spacing.xs, minHeight: 48,
    borderRadius: radius.input, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border,
    padding: spacing.sm, color: colors.text, fontSize: fontSize.body },
  list: { paddingHorizontal: spacing.screen, paddingBottom: spacing.md },
  row: { minHeight: 52, paddingVertical: spacing.xs, flexDirection: 'row', alignItems: 'center',
    gap: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  name: { flex: 1, color: colors.text, fontSize: fontSize.body },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  dimmed: { opacity: 0.6 },
});
