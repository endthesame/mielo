import { useEffect, useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { SelectionMark } from '@/components/SelectionMark';
import { AppIcon } from '@/components/AppIcon';
import { useInterfaceLanguage, useTranslation } from '../../../i18n/use-translation';
import { translationLanguageName } from '../../../languages/translation-preference';
import { useAiTranslation } from '../../../translation/use-ai-translation';
import { applyDraftTranslations, undoDraftTranslations } from './draft-translation';
import { appleTranslation } from '../../../translation/apple-translation';
import TranslationField from '../../../translation/TranslationField';
import type { TranslationPair } from '../../../translation/engine';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { ImportIndex, type WordPair, MAX_IMPORT_ROWS } from '../import-row';
import { prepareDraft, type DraftWord } from './draft';
import { candidateIssues } from './WordField';
import { canTranslateDraftWord, editDraftWord } from './draft-translation';
import { usePhotoTranslation } from './use-photo-translation';
import { resolveBlank } from '../../../cloze/blank';
import { createGapMatcher } from '../../../cloze/cloze-gap';
import SentenceField from '../../SentenceField';
import TranslationConflict from '../TranslationConflict';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';

type Props = {
  generated?: boolean;
  draft: DraftWord[];
  existingWords: WordPair[];
  sources: ReactNode;
  deckName: string;
  pair: TranslationPair;
  busy: boolean;
  message: string;
  onChange: Dispatch<SetStateAction<DraftWord[]>>;
  onMore?: () => void;
  onBlur: () => void;
  onSave: (batch: ReturnType<typeof prepareDraft>) => void;
};

export default function TranslationDraft({ generated, draft, existingWords, sources, deckName, pair, busy, message, onChange, onMore, onBlur, onSave }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const [removed, setRemoved] = useState<{ row: DraftWord; index: number }>();
  useEffect(() => {
    if (!removed || !draft.length) return;
    const timeout = setTimeout(() => setRemoved(undefined), 6500);
    return () => clearTimeout(timeout);
  }, [removed, draft.length]);
  const existing = useMemo(() => new ImportIndex(existingWords), [existingWords]);
  const batch = useMemo(() => prepareDraft(draft, existing, pair.source), [draft, existing, pair.source]);
  const blankCount = useMemo(() => {
    if (!generated || !batch.rows.some(row => row.example)) return null;
    const matcher = createGapMatcher(pair.source);
    return batch.ready.filter(row => row.example && resolveBlank(matcher, row.example, row.text)).length;
  }, [batch, pair.source, generated]);
  const eligible = batch.rows.filter(canTranslateDraftWord);
  const needsTranslation = !batch.ready.length && eligible.length > 0;
  const translator = usePhotoTranslation(pair, onChange);
  const ai = useAiTranslation(pair, (originals, translated, operation) => onChange(current => {
    const checked = prepareDraft(current, existing, pair.source).rows.filter(canTranslateDraftWord);
    const valid = new Map(checked.filter(row => originals.get(row.id)?.revision === row.revision &&
      originals.get(row.id)?.text === row.text).map(row => [row.id, row]));
    return applyDraftTranslations(current, valid, translated, operation);
  }), operation => onChange(current => undoDraftTranslations(current, operation)));
  const available = translator.available || ai.available;
  const { progress } = translator;
  const translating = progress?.status === 'running';
  const target = translationLanguageName(pair.target, locale);
  const filled = progress ? draft.filter(row => row.translatedBy === progress.id).length : 0;
  const batchResult = progress && !translating && progress.rowId === undefined;
  const showBulk = available && draft.length > 1 && eligible.length > 0 && !translating;

  function update(id: number, patch: { text: string } | { translation: string }) {
    if (busy) return;
    onChange(current => current.map(row => row.id === id ? editDraftWord(row, patch) : row));
  }

  return <SafeAreaView edges={['bottom', 'left', 'right']} style={layout.screen}>
    {ai.sheet}
    {translator.job && <appleTranslation.Task job={translator.job} onUpdate={translator.update} />}
    <KeyboardAvoidingView style={layout.screen} behavior="padding">
      <FlatList data={batch.rows} keyExtractor={row => String(row.id)} contentContainerStyle={layout.content}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
        ListHeaderComponent={<View style={styles.header}>
          {sources}
          {!generated && <PhotoImportStep step={3} />}
          <Text accessibilityRole="header" style={layout.title}>{t("Check your cards")}</Text>
          {!draft.length && <Text style={layout.hint}>{t('No cards in this draft.')}</Text>}
          <View style={styles.deckRow}>
            <Text style={styles.deckName}>{t("{deck} · Cards: {count}", { deck: deckName, count: draft.length })}</Text>
            {onMore && <Button variant="text" title={t(generated ? 'Edit prompt' : "Add another photo")} onPress={onMore} disabled={busy || translating || ai.busy || draft.length >= MAX_IMPORT_ROWS} />}
          </View>
          {blankCount !== null && <Text style={styles.direction}>
            {t('Fill-in-the-blank exercises ready: {ready}', { ready: blankCount })}
          </Text>}
          {(available || progress || translator.availability === 'unsupported') && <Text style={styles.direction}>
            {translationLanguageName(pair.source, locale)} → {target}
          </Text>}
          {!ai.available && translator.availability === 'unsupported' && eligible.length > 0 &&
            <Text style={styles.direction}>{t('This language pair is unavailable.')}</Text>}
          {ai.feedback}
          {progress && translating && <View style={styles.deckRow}>
            <Text style={[styles.direction, styles.progressText]}>{t('Processed {count} of {total}', { count: progress.processed, total: progress.total })}</Text>
            <Button title={t('Stop translation')} variant="text" onPress={translator.stop} />
          </View>}
          {batchResult && <>
            <Text style={styles.direction} accessibilityLiveRegion="polite">
              {t('Filled {count} of {total} translations.', { count: filled, total: progress.total })}
              {progress.status === 'failed' ? ` ${t('Couldn’t translate. Try again.')}` : ''}
              {progress.status === 'stopped' ? ` ${t('Translation stopped.')}` : ''}
            </Text>
            {filled > 0 && <Button title={t('Undo fill')} variant="text" disabled={busy} onPress={translator.undo} />}
          </>}
          {showBulk && <Button title={t('Fill translations ({count})', { count: eligible.length })}
            variant="secondary" disabled={busy || ai.busy} onPress={() => ai.choose(eligible, translator.available ? () => void translator.start(eligible, target) : undefined)} />}
        </View>}
        ListFooterComponent={!generated && onMore && draft.length > 3
          ? <Button title={t("Add another photo")} variant="text" onPress={onMore}
            disabled={busy || translating || ai.busy || draft.length >= MAX_IMPORT_ROWS} /> : undefined}
        renderItem={({ item, index }) => {
          const number = index + 1;
          return <View style={styles.card}>
            <View style={styles.cardHeader}>
              {generated && !item.previous && <Pressable style={styles.remove} accessibilityRole="checkbox" disabled={busy || !!item.issue}
                accessibilityLabel={t('Select card {number}', { number })} accessibilityState={{ checked: item.checked }}
                onPress={() => onChange(current => current.map(row => row.id === item.id ? { ...row, selected: !row.selected } : row))}>
                <SelectionMark checked={item.checked} />
              </Pressable>}
              <Text accessibilityRole="header" style={styles.cardNumber}>
                {t("Card {value}", { value: String(number).padStart(2, '0') })}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Remove card {value} from draft", { value: number })}
                accessibilityState={{ disabled: busy }} disabled={busy}
                onPress={() => {
                  if (!generated) setRemoved({ row: draft[index], index });
                  onChange(current => current.filter(row => row.id !== item.id));
                }}
                style={({ pressed }) => [styles.remove, (pressed || busy) && styles.dimmed]}>
                <AppIcon name="xmark" color={colors.text} size={17} />
              </Pressable>
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t("Word or phrase")}</Text>
              <TextInput onBlur={onBlur} value={item.text} editable={!busy} multiline scrollEnabled={false} autoCorrect={false}
                accessibilityLabel={t("Word or phrase, card {value}", { value: number })}
                style={[styles.input, styles.word]}
                onChangeText={text => update(item.id, { text })} />
              {item.issue && <Text style={styles.warning}>{t(candidateIssues[item.issue])}</Text>}
            </View>
            <View style={styles.field}>
              <Text style={styles.label}>{t("Translation")}</Text>
              <TranslationField onBlur={onBlur} value={item.translation} editable={!busy} multiline scrollEnabled={false}
                accessibilityLabel={t("Translation for {word}", { word: item.text })}
                placeholder={t("Enter translation")} placeholderTextColor={colors.muted} style={styles.input}
                onChangeText={translation => update(item.id, { translation })}
                feedback={!item.translation.trim() && progress?.rowId === item.id && progress.status === 'failed'
                  ? t('Couldn’t translate. Try again.') : undefined}
                action={available && item.checked ? {
                  label: t('Translate “{word}” into {language}', { word: item.text, language: target }),
                  busy: ai.quickId === item.id || (translating && progress?.rowId === item.id), disabled: busy || translating || ai.busy,
                  run: () => ai.choose([item], translator.available ? () => void translator.start([item], target, item.id) : undefined),
                } : undefined} />
            </View>
            {item.previous && <TranslationConflict previous={item.previous} selected={!!item.separate}
              disabled={busy} onToggle={() => onChange(current => current.map(row => row.id === item.id
                ? { ...row, selected: true, separate: !row.separate } : row))} />}
            {!generated && item.sentence && !item.example && <View style={styles.field}>
              <Text style={styles.label}>{item.sentence}</Text>
              <Button title={t("Use sentence as example")} variant="text" align="start" disabled={busy}
                onPress={() => onChange(current => current.map(row => {
                  if (row.id !== item.id || !row.sentence) return row;
                  const gap = createGapMatcher(pair.source).find(row.sentence, row.text, 'automatic');
                  return { ...row, example: { ai: false, text: row.sentence, translation: '', gap }, needsReview: false };
                }))} />
            </View>}
            {item.example && <ExampleFields language={pair.source} onBlur={onBlur} row={item} busy={busy} change={patch =>
              onChange(current => current.map(row => row.id === item.id ? { ...row, ...patch } : row))} />}
          </View>;
        }} />
      <View style={layout.footer}>
        {removed && <View style={styles.deckRow}>
          <Text style={styles.hint} accessibilityLiveRegion="polite">{t('Card removed')}</Text>
          <Button title={t('Undo')} variant="text" disabled={busy} onPress={() => {
            onChange(rows => [...rows.slice(0, removed.index), removed.row, ...rows.slice(removed.index)]);
            setRemoved(undefined);
          }} />
        </View>}
        {!!draft.length && <Button title={busy ? t("Adding…") : t("Add to deck ({count})", { count: batch.ready.length })}
          disabled={!batch.ready.length || ai.busy || translating} busy={busy} onPress={() => {
            setRemoved(undefined);
            translator.cancelForSave();
            onSave(batch);
          }} />}
        {!message && !!draft.length && <Text style={styles.hint} accessibilityLiveRegion="polite">
          {needsTranslation ? t("Enter a translation to add a card.") : batch.remaining.length
            ? t('Cards left in the draft: {count}', { count: batch.remaining.length })
            : t("Ready: {ready} of {total}", { ready: batch.ready.length, total: draft.length })}
          {!!batch.skipped && ' · ' + t('Duplicates skipped: {count}', { count: batch.skipped })}
        </Text>}
        {!!message && <Text accessibilityLiveRegion="polite" style={styles.hint}>{message}</Text>}
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

function ExampleFields({ row, busy, change, onBlur, language }: { language: string; onBlur: () => void; row: DraftWord; busy: boolean; change: (patch: Partial<DraftWord>) => void }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const example = row.example;
  if (!example) return null;
  return <View style={styles.field}>
    <Button title={open ? t('Example') : example.text || t('Example')} expanded={open} variant="text"
      align="start" onPress={() => setOpen(!open)} />
    {open && <>
      <SentenceField example={example} language={language} word={row.text} onBlur={onBlur}
        disabled={busy} change={next => change({ example: next })} />
      <TextInput onBlur={onBlur} style={styles.input} multiline editable={!busy} accessibilityLabel={t('Example translation')}
        value={example.translation} onChangeText={translation => change({ example: { ...example, translation } })} />
      <Button title={t('Remove example')} variant="destructive" disabled={busy} onPress={() => change({ example: undefined })} />
    </>}
    {row.needsReview && <>
      <Text style={styles.warning}>{t('Check the example after editing. It will be skipped until confirmed.')}</Text>
      <Button title={t('Use example')} variant="text" disabled={busy || !example.text.trim()} onPress={() => change({ needsReview: false })} />
    </>}
  </View>;
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs },
  deckRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: spacing.xs },
  deckName: { flexShrink: 1, color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  direction: { color: colors.muted, fontSize: fontSize.caption },
  progressText: { flexShrink: 1 },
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
