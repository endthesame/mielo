import { useMemo, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { LibraryIcon } from '../../../decks/library-controls';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { importWordKey, MAX_IMPORT_ROWS } from '../import-row';
import { prepareDraft, type DraftWord } from './draft';
import { candidateIssues } from './WordField';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';

type Props = {
  draft: DraftWord[];
  existingWords: string[];
  sources: ReactNode;
  deckName: string;
  busy: boolean;
  message: string;
  onChange: (words: DraftWord[]) => void;
  onAddPhoto: () => void;
  onSave: (batch: ReturnType<typeof prepareDraft>) => void;
};

export default function TranslationDraft({ draft, existingWords, sources, deckName, busy, message, onChange, onAddPhoto, onSave }: Props) {
  const t = useTranslation();
  const existing = useMemo(() => new Set(existingWords.map(importWordKey)), [existingWords]);
  const batch = prepareDraft(draft, existing);
  const needsTranslation = !batch.ready.length && batch.rows.some(row => row.checked);

  function update(index: number, patch: Partial<Omit<DraftWord, 'id'>>) {
    if (busy) return;
    const next = draft.slice();
    next[index] = { ...draft[index], ...patch };
    onChange(next);
  }

  return <SafeAreaView edges={['bottom', 'left', 'right']} style={layout.screen}>
    <KeyboardAvoidingView style={layout.screen} behavior="padding">
      <FlatList data={batch.rows} keyExtractor={row => String(row.id)} contentContainerStyle={layout.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        ListHeaderComponent={<View style={styles.header}>
          {sources}
          <PhotoImportStep step={3} />
          <Text accessibilityRole="header" style={layout.title}>{t("Check your cards")}</Text>
          <Text style={layout.hint}>{t("Check the words and enter their translations.")}</Text>
          <View style={styles.deckRow}>
            <Text style={styles.deckName}>{t("{deck} · Cards: {count}", { deck: deckName, count: draft.length })}</Text>
            <Button variant="text" title={t("Add another photo")} onPress={onAddPhoto} disabled={busy || draft.length >= MAX_IMPORT_ROWS} />
          </View>
        </View>}
        renderItem={({ item, index }) => {
          const number = index + 1;
          return <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text accessibilityRole="header" style={styles.cardNumber}>
                {t("Card {value}", { value: String(number).padStart(2, '0') })}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Remove card {value} from draft", { value: number })}
                accessibilityState={{ disabled: busy }} disabled={busy}
                onPress={() => onChange(draft.filter(row => row.id !== item.id))}
                style={({ pressed }) => [styles.remove, (pressed || busy) && styles.dimmed]}>
                <LibraryIcon name="xmark" color={colors.text} size={17} />
              </Pressable>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t("Word or phrase")}</Text>
              <TextInput value={item.text} editable={!busy} multiline scrollEnabled={false} autoCorrect={false}
                accessibilityLabel={t("Word or phrase, card {value}", { value: number })}
                style={[styles.input, styles.word]}
                onChangeText={text => update(index, { text })} />
              {item.issue && <Text style={styles.warning}>{t(candidateIssues[item.issue])}</Text>}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t("Translation")}</Text>
              <TextInput value={item.translation} editable={!busy} multiline scrollEnabled={false}
                accessibilityLabel={t("Translation for {word}", { word: item.text })}
                placeholder={t("Enter translation")} placeholderTextColor={colors.muted} style={styles.input}
                onChangeText={translation => update(index, { translation })} />
            </View>
          </View>;
        }} />
      <View style={layout.footer}>
        <Button title={busy ? t("Adding…") : t("Add ready entries ({count})", { count: batch.ready.length })}
          disabled={!batch.ready.length} busy={busy} onPress={() => onSave(batch)} />
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t("Ready: {ready} of {total}", { ready: batch.ready.length, total: draft.length })}
          {needsTranslation && !message && ` · ${t("Enter a translation to add a card.")}`}
        </Text>
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.hint}>{message}</Text>}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  deckRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.xs },
  deckName: { flexShrink: 1, color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  card: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md, gap: spacing.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  cardNumber: { flex: 1, color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '800', textTransform: 'uppercase' },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.55 },
  field: { gap: spacing.xxs },
  label: { color: colors.muted, fontSize: fontSize.body, fontWeight: '600' },
  input: { minHeight: 48, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, fontSize: fontSize.body,
    color: colors.text, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input },
  word: { fontWeight: '600' },
  warning: { color: colors.caution, fontSize: fontSize.caption },
  hint: { fontSize: fontSize.caption, color: colors.muted, textAlign: 'center' },
});
