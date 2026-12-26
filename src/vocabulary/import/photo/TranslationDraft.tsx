import { useMemo, type ReactNode } from 'react';
import { FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { importWordKey, MAX_IMPORT_ROWS } from '../import-row';
import { applySelection } from './candidates';
import { prepareDraft, type DraftWord } from './draft';
import WordField from './WordField';

type Props = {
  draft: DraftWord[];
  existingWords: string[];
  sources: ReactNode;
  busy: boolean;
  message: string;
  onChange: (words: DraftWord[]) => void;
  onAddPhoto: () => void;
  onSave: (batch: ReturnType<typeof prepareDraft>) => void;
};

export default function TranslationDraft({ draft, existingWords, sources, busy, message, onChange, onAddPhoto, onSave }: Props) {
  const t = useTranslation();
  const existing = useMemo(() => new Set(existingWords.map(importWordKey)), [existingWords]);
  const batch = prepareDraft(draft, existing);

  function update(index: number, patch: Partial<Omit<DraftWord, 'id'>>) {
    if (busy) return;
    const next = draft.slice();
    next[index] = { ...draft[index], ...patch };
    onChange(patch.translation === undefined ? applySelection(next, existing) : next);
  }

  return <SafeAreaView edges={['bottom']} style={styles.screen}>
    <FlatList data={batch.rows} keyExtractor={row => String(row.id)} contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
      ListHeaderComponent={<>
        {sources}
        <Text style={styles.hint}>{t("Only checked words with a translation will be added. The rest stay here until you close import.")}</Text>
        <Button variant="text" title={t("Add another photo")} onPress={onAddPhoto} disabled={busy || draft.length >= MAX_IMPORT_ROWS} />
      </>}
      renderItem={({ item, index }) => <WordField item={item} index={index} disabled={busy}
        onChange={patch => update(index, patch)}>
        <TextInput value={item.translation} editable={!busy} multiline scrollEnabled={false}
          accessibilityLabel={t("Translation for {word}", { word: item.text })}
          placeholder={t("Translation *")} placeholderTextColor={colors.muted} style={styles.input}
          onChangeText={translation => update(index, { translation })} />
        {!item.checked && <Button title={t("Remove from draft")} variant="destructive" disabled={busy}
          onPress={() => onChange(draft.filter(row => row.id !== item.id))} />}
      </WordField>} />
    <View style={styles.footer}>
      {!!message && <Text accessibilityLiveRegion="polite" style={styles.hint}>{message}</Text>}
      <Button title={busy ? t("Adding…") : t("Add ready entries ({count})", { count: batch.ready.length })}
        disabled={!batch.ready.length} busy={busy} onPress={() => onSave(batch)} />
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  footer: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.xs },
  hint: { fontSize: fontSize.caption, color: colors.muted },
  input: { minHeight: 48, padding: spacing.sm, color: colors.text, fontSize: fontSize.body, backgroundColor: colors.surface, borderRadius: radius.input },
});
