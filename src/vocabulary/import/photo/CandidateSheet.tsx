import { useMemo, useRef, useState } from 'react';
import { FlatList, Keyboard, Modal, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { importWordKey, MAX_IMPORT_ROWS } from '../import-row';
import { applySelection, checkCandidates, cleanPhrase, type Candidate, type PhotoReview } from './candidates';
import WordField from './WordField';

type CheckedCandidate = ReturnType<typeof checkCandidates<Candidate>>[number];

type Props = {
  review: PhotoReview;
  existingWords: string[];
  draftWords: string[];
  onConfirm: (words: string[]) => void;
  onChange: (rows: Candidate[]) => void;
  onClose: () => void;
};

export default function CandidateSheet({ review, existingWords, draftWords, onConfirm, onChange, onClose }: Props) {
  const t = useTranslation();
  const list = useRef<FlatList<CheckedCandidate>>(null);
  const [showSource, setShowSource] = useState(!review.rows.length);
  const [fragment, setFragment] = useState('');
  const [manual, setManual] = useState('');
  const existing = useMemo(() => new Set(existingWords.map(importWordKey)), [existingWords]);
  const draft = useMemo(() => new Set(draftWords.map(importWordKey)), [draftWords]);
  const rows = checkCandidates(review.rows, existing, draft);
  const selected = rows.filter(row => row.checked);
  const count = selected.length;
  const overLimit = count + draftWords.length > MAX_IMPORT_ROWS;
  const limit = rows.length >= MAX_IMPORT_ROWS;

  function update(id: number, patch: Partial<Pick<Candidate, 'text' | 'selected'>>) {
    const next = review.rows.map(row => row.id === id ? { ...row, ...patch } : row);
    onChange(applySelection(next, existing, draft));
  }

  function add(text: string, source: string) {
    if (limit || !text.trim()) return;
    Keyboard.dismiss();
    const row = { id: review.rows.length, text: cleanPhrase(text), selected: true, source };
    onChange(applySelection([...review.rows, row], existing, draft));
    setManual('');
    setFragment('');
    setShowSource(false);
    requestAnimationFrame(() => list.current?.scrollToEnd());
  }

  return <Modal animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
    <SafeAreaView style={styles.sheet} edges={['bottom', 'left', 'right']}>
      <View style={styles.toolbar}>
        <Text accessibilityRole="header" style={styles.title}>{t("Selected words: {count}", { count })}</Text>
        <Button title={t("Back")} variant="text" onPress={onClose} />
      </View>
      <FlatList ref={list} data={rows} keyExtractor={row => String(row.id)}
        contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        ListHeaderComponent={<View style={styles.group}>
          {review.ambiguous && <Text style={styles.hint}>{t("Several columns may overlap. Go back and select one column, or add words from the source text.")}</Text>}
          {!review.ambiguous && !rows.length && <Text style={styles.hint}>{t("No clear vocabulary entries found. Select a phrase in the source text.")}</Text>}
          <Button title={showSource ? t("Hide source text") : t("Show source text")} variant="secondary"
            expanded={showSource} onPress={() => { setFragment(''); setShowSource(!showSource); }} />
          {showSource && <>
            <TextInput readOnly multiline value={review.source} style={styles.source}
              accessibilityLabel={t("Source text")} onSelectionChange={({ nativeEvent: { selection } }) => {
                setFragment(review.source.slice(selection.start, selection.end).trim());
              }} />
            <Button title={t("Add selected text")} disabled={!fragment || limit} onPress={() => add(fragment, fragment)} />
          </>}
          {rows.length > 0 && <Button variant="text" title={count ? t("Clear selection") : t("Select all words")}
            onPress={() => onChange(applySelection(review.rows.map(row => ({ ...row, selected: !count })), existing, draft))} />}
        </View>}
        renderItem={({ item, index }) => <WordField item={item} index={index}
          onChange={patch => update(item.id, patch)}>
          {item.source && item.source !== item.text && <Text selectable style={styles.hint}>{item.source}</Text>}
        </WordField>}
        ListFooterComponent={limit ? <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>
          : <View style={styles.manual}>
            <TextInput placeholder={t("Missing word or phrase")} accessibilityLabel={t("Missing word or phrase")}
              placeholderTextColor={colors.muted} style={[styles.input, styles.field]} value={manual}
              onChangeText={setManual} onSubmitEditing={() => add(manual, '')} />
            <Button variant="text" title={t("Add")} disabled={!manual.trim()} onPress={() => add(manual, '')} />
          </View>} />
      <View style={styles.footer}>
        {overLimit && <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>}
        <Button title={t("Add to draft")} disabled={!count || overLimit}
          onPress={() => onConfirm(selected.map(row => cleanPhrase(row.text)))} />
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  footer: { padding: spacing.md, gap: spacing.xs },
  sheet: { flex: 1, backgroundColor: colors.background },
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.xs },
  title: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingBottom: spacing.screen },
  group: { gap: spacing.sm, paddingBottom: spacing.sm },
  source: { minHeight: 100, maxHeight: 240, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, fontSize: fontSize.body, color: colors.text },
  hint: { fontSize: fontSize.caption, color: colors.muted },
  warning: { fontSize: fontSize.caption, color: colors.caution },
  field: { flex: 1 },
  input: { fontSize: fontSize.body, color: colors.text, minHeight: 48, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input },
  manual: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.md },
});
