import { useAi } from '../../../ai/connection';
import type { TranslationPair } from '../../../translation/engine';
import ExtractCards from './ExtractCards';
import { useMemo, useRef, useState } from 'react';
import { FlatList, ScrollView, Keyboard, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { AppIcon } from '@/components/AppIcon';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { importWordKey, pairKey, type WordPair, MAX_IMPORT_ROWS } from '../import-row';
import { applySelection, checkCandidates, cleanPhrase, type Candidate, type PhotoReview } from './candidates';
import WordField, { candidateIssues } from './WordField';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';

type CheckedCandidate = ReturnType<typeof checkCandidates<Candidate>>[number];

type Props = {
  review: PhotoReview;
  existingWords: WordPair[];
  draftWords: WordPair[];
  pair: TranslationPair;
  onConfirm: (words: Candidate[]) => void;
  onChange: (rows: Candidate[]) => void;
  onClose: () => void;
};

export default function CandidateSheet({ pair, review, existingWords, draftWords, onConfirm, onChange, onClose }: Props) {
  const t = useTranslation();
  const ai = useAi();
  const [extract, setExtract] = useState(false);
  const [more, setMore] = useState(false);
  const list = useRef<FlatList<CheckedCandidate>>(null);
  const [showSource, setShowSource] = useState(!review.rows.length);
  const [fragment, setFragment] = useState('');
  const [manual, setManual] = useState('');
  const [sourceMessage, setSourceMessage] = useState<{ text: string; warning: boolean }>();
  const existing = useMemo(() => new Set(existingWords.map(pairKey)), [existingWords]);
  const draft = useMemo(() => new Set(draftWords.map(pairKey)), [draftWords]);
  const rows = checkCandidates(review.rows, existing, draft, pair.source);
  const selected = rows.filter(row => row.checked);
  const count = selected.length;
  const overLimit = count + draftWords.length > MAX_IMPORT_ROWS;
  const limit = rows.length >= MAX_IMPORT_ROWS;

  function update(id: number, patch: Partial<Pick<Candidate, 'text' | 'selected'>>) {
    setSourceMessage(undefined);
    const next = review.rows.map(row => row.id === id ? { ...row, ...patch, translation: patch.text === undefined ? row.translation : undefined } : row);
    onChange(applySelection(next, existing, draft, pair.source));
  }

  function toggleAll() {
    setSourceMessage(undefined);
    const next = review.rows.map(row => ({ ...row, selected: !count }));
    onChange(applySelection(next, existing, draft, pair.source));
  }

  function add(text: string, source: string) {
    if (limit || !text.trim()) return;
    const row = { id: review.rows.length, text: cleanPhrase(text), selected: true, source };
    if (source) {
      const match = rows.find(item => importWordKey(item.text) === importWordKey(row.text));
      const issue = checkCandidates([row], existing, draft, pair.source)[0].issue;
      if (issue || match?.checked) {
        setSourceMessage({ text: t(candidateIssues[issue ?? 'duplicate']), warning: true });
        return;
      }
      if (match) update(match.id, { selected: true });
      else onChange(applySelection([...review.rows, row], existing, draft, pair.source));
      setSourceMessage({ text: t("Added to selection: {word}", { word: row.text }), warning: false });
      return;
    }
    Keyboard.dismiss();
    onChange(applySelection([...review.rows, row], existing, draft, pair.source));
    setManual('');
    requestAnimationFrame(() => list.current?.scrollToEnd());
  }

  return <Modal animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
    <SafeAreaView style={layout.screen}>
      <KeyboardAvoidingView style={layout.screen} behavior="padding">
        {extract ? <ScrollView contentContainerStyle={layout.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
          <ExtractCards pair={pair} text={review.source} close={() => setExtract(false)} onResult={result => {
            const next = [...review.rows];
            const byWord = new Map(next.map((row, index) => [importWordKey(row.text), index]));
            for (const candidate of result.rows) {
              const key = importWordKey(candidate.text);
              const index = byWord.get(key);
              const previous = index === undefined ? undefined : next[index].translation;
              if (index !== undefined && (!candidate.translation || !previous ||
                importWordKey(candidate.translation) === importWordKey(previous))) {
                if (!next[index].translation) next[index] = {
                  ...next[index], translation: candidate.translation, uncertain: candidate.uncertain,
                  selected: next[index].selected && !candidate.uncertain,
                };
              } else if (next.length < MAX_IMPORT_ROWS) {
                byWord.set(key, next.length);
                next.push({ ...candidate, id: next.length });
              }
            }
            onChange(next);
            setMore(!!result.hasMore);
            setExtract(false);
          }} />
        </ScrollView> : <>
        <View style={styles.toolbar}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Back")}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]} onPress={onClose}>
            <AppIcon name="chevron.left" size={18} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>{t("Review results")}</Text>
        </View>
        <FlatList ref={list} data={rows} keyExtractor={row => String(row.id)}
          contentContainerStyle={[layout.content, styles.list]}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          ListHeaderComponent={<View style={styles.group}>
            <PhotoImportStep step={2} />
            <Text accessibilityRole="header" style={layout.title}>{t("What would you like to add?")}</Text>
            <Text style={layout.hint}>{t("Choose the words and phrases you want to keep.")}</Text>
            {ai && !!review.source && <Button title={t('Extract from text')} variant="secondary" onPress={() => { setSourceMessage(undefined); setExtract(true); }} />}
            {(review.hasMore || more) && <Text style={styles.hint}>{t('More entries may remain. Select another area to continue.')}</Text>}
            <View style={styles.counters}>
              <Text style={styles.hint}>{t("Found: {count}", { count: rows.length })}</Text>
              <Text accessibilityLiveRegion="polite" style={styles.selected}>{t("Selected words: {count}", { count })}</Text>
            </View>
            {review.ambiguous && <Text style={styles.hint}>{t("Several columns may overlap. Go back and select one column, or add words from the source text.")}</Text>}
            {!review.ambiguous && !rows.length && <Text style={styles.hint}>{t("No clear vocabulary entries found. Select a phrase in the source text.")}</Text>}
            <View style={styles.tools}>
              {!!review.source && <Button title={showSource ? t("Hide source text") : t("Show source text")} variant="text"
                expanded={showSource} onPress={() => { setFragment(''); setSourceMessage(undefined); setShowSource(!showSource); }} />}
              {rows.length > 0 && <Button variant="text" title={count ? t("Clear selection") : t("Select all words")}
                onPress={toggleAll} />}
            </View>
            {showSource && <>
              <TextInput readOnly multiline value={review.source} style={styles.source}
                accessibilityLabel={t("Source text")} onSelectionChange={({ nativeEvent: { selection } }) => {
                  setFragment(review.source.slice(selection.start, selection.end).trim());
                  setSourceMessage(undefined);
                }} />
              <Button title={t("Add selected text")} disabled={!fragment || limit} onPress={() => add(fragment, fragment)} />
              {sourceMessage && <Text accessibilityLiveRegion="polite" style={sourceMessage.warning ? styles.warning : styles.hint}>
                {sourceMessage.text}
              </Text>}
            </>}
          </View>}
          renderItem={({ item, index }) => <WordField item={item} index={index} first={index === 0} last={index === rows.length - 1}
            onChange={patch => update(item.id, patch)}>
            {!!item.translation && <Text style={styles.rowSource}>{item.translation}</Text>}
            {item.uncertain && <Text style={styles.warning}>{t("Review this match")}</Text>}
            {!!item.source && item.source !== item.text && <Text selectable style={styles.rowSource}>{item.source}</Text>}
          </WordField>}
          ListFooterComponent={limit ? <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>
            : <View style={styles.manual}>
              <TextInput placeholder={t("Missing word or phrase")} accessibilityLabel={t("Missing word or phrase")}
                placeholderTextColor={colors.muted} style={[styles.input, styles.field]} value={manual}
                onChangeText={setManual} onSubmitEditing={() => add(manual, '')} />
              <Button variant="text" title={t("Add")} disabled={!manual.trim()} onPress={() => add(manual, '')} />
            </View>} />
        <View style={layout.footer}>
          {overLimit && <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>}
          <Button title={t("Prepare cards")} disabled={!count || overLimit}
            onPress={() => onConfirm(selected.map(row => ({ ...row, text: cleanPhrase(row.text) })))} />
        </View>
        </>}
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.xs },
  back: { width: 44, height: 44, marginLeft: -spacing.xs, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.6 },
  title: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  list: { gap: 0 },
  group: { gap: spacing.xs, marginBottom: spacing.sm },
  tools: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.xs },
  rowSource: { color: colors.muted, fontSize: fontSize.caption, paddingBottom: spacing.xs },
  counters: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  selected: { color: colors.primaryDark, backgroundColor: colors.primarySoft, borderRadius: radius.input, overflow: 'hidden',
    fontSize: fontSize.caption, fontWeight: '700', paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs },
  source: { minHeight: 100, maxHeight: 240, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, fontSize: fontSize.body, color: colors.text },
  hint: { fontSize: fontSize.caption, color: colors.muted },
  warning: { fontSize: fontSize.caption, color: colors.caution },
  field: { flex: 1 },
  input: { fontSize: fontSize.body, color: colors.text, minHeight: 48, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input },
  manual: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.md },
});
