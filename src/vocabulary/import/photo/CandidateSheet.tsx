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
import { contextSentence } from './draft';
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
  const line = useRef('');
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
    const row = { id: review.rows.length, text: cleanPhrase(text), selected: true, source,
      sentence: source && ['ko', 'kor'].includes(pair.source) ? contextSentence(text, source) : undefined };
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
          <Text accessibilityRole="header" style={styles.title}>{t("Select words")}</Text>
        </View>
        <FlatList ref={list} data={rows} keyExtractor={row => String(row.id)}
          contentContainerStyle={[layout.content, styles.list]}
          keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
          ListHeaderComponent={<View style={styles.group}>
            <PhotoImportStep step={2} />
            {ai && !!review.source && <Button title={t('Extract from text')} variant="secondary" onPress={() => { setSourceMessage(undefined); setExtract(true); }} />}
            {(review.hasMore || more) && <Text style={styles.hint}>{t('More entries may remain. Select another area to continue.')}</Text>}
            <View style={styles.tools}>
              <Text accessibilityLiveRegion="polite" style={styles.selected}>{t("Selected {count} of {total}", { count, total: rows.length })}</Text>
              {rows.length > 0 && <Button variant="text" title={count ? t("Clear selection") : t("Select all words")}
                onPress={toggleAll} />}
            </View>
            {review.ambiguous && <Text style={styles.hint}>{t("Check the unselected items. Some words may belong to different columns.")}</Text>}
            {!review.ambiguous && !rows.length && <Text style={styles.hint}>{t("No clear vocabulary entries found. Select a phrase in the source text.")}</Text>}
            {!!review.source && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showSource }}
              style={styles.disclosure} onPress={() => { setFragment(''); setSourceMessage(undefined); setShowSource(!showSource); }}>
              <Text style={styles.link}>{t("Source text")}</Text>
              <AppIcon name={showSource ? 'chevron.up' : 'chevron.down'} size={13} color={colors.primaryDark} />
            </Pressable>}
            {showSource && <>
              <TextInput readOnly multiline value={review.source} style={styles.source}
                accessibilityLabel={t("Source text")} onSelectionChange={({ nativeEvent: { selection } }) => {
                  const start = review.source.lastIndexOf('\n', selection.start - 1) + 1;
                  const end = review.source.indexOf('\n', selection.end);
                  line.current = review.source.slice(start, end === -1 ? undefined : end);
                  setFragment(review.source.slice(selection.start, selection.end).trim());
                  setSourceMessage(undefined);
                }} />
              <Button title={t("Add selected text")} disabled={!fragment || limit} onPress={() => add(fragment, line.current)} />
              {sourceMessage && <Text accessibilityLiveRegion="polite" style={sourceMessage.warning ? styles.warning : styles.hint}>
                {sourceMessage.text}
              </Text>}
            </>}
          </View>}
          renderItem={({ item, index }) => <WordField item={item} index={index} first={index === 0} last={index === rows.length - 1}
            onChange={patch => update(item.id, patch)}>
            {!!item.translation && <Text style={styles.rowSource}>{item.translation}</Text>}
            {item.uncertain && <Text style={styles.warning}>{t("Check the recognized text")}</Text>}
            {!!item.source && item.source !== item.text && (!item.source.includes(item.text) || item.uncertain || item.sentence) && <Text selectable style={styles.rowSource}>{item.source}</Text>}
          </WordField>}
          ListFooterComponent={limit ? <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>
            : <View style={styles.manual}>
              <TextInput placeholder={t("Word or phrase")} accessibilityLabel={t("Missing word or phrase")}
                placeholderTextColor={colors.muted} style={[styles.input, styles.field]} value={manual}
                onChangeText={setManual} onSubmitEditing={() => add(manual, '')} />
              <Button variant="text" title={t("Add")} disabled={!manual.trim()} onPress={() => add(manual, '')} />
            </View>} />
        <View style={layout.footer}>
          {overLimit && <Text style={styles.warning}>{t("Import up to 5,000 entries at a time.")}</Text>}
          <Button title={t("Go to cards ({count})", { count: count + draftWords.length })} disabled={(!count && !draftWords.length) || overLimit}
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
  tools: { alignItems: 'center', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: spacing.xs },
  rowSource: { color: colors.muted, fontSize: fontSize.caption, paddingBottom: spacing.xs },
  link: { fontSize: fontSize.body, color: colors.primaryDark, fontWeight: '600', flexShrink: 1 },
  disclosure: { minHeight: 44, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.xs },
  selected: { color: colors.primaryDark, backgroundColor: colors.primarySoft, borderRadius: radius.input, overflow: 'hidden',
    fontSize: fontSize.caption, fontWeight: '700', paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs },
  source: { minHeight: 100, maxHeight: 240, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, fontSize: fontSize.body, color: colors.text },
  hint: { fontSize: fontSize.caption, color: colors.muted },
  warning: { fontSize: fontSize.caption, color: colors.caution },
  field: { flex: 1 },
  input: { fontSize: fontSize.body, color: colors.text, minHeight: 48, padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input },
  manual: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingTop: spacing.md },
});
