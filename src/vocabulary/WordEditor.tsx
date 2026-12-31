import { hasContent, nextRowId, type ManualRow as Row } from './drafts/draft';
import type { DraftSession } from './drafts/session';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Button from '../components/Button';
import { Sheet } from '../components/Sheet';
import type { Deck } from '../decks/deck';
import { AppIcon } from '@/components/AppIcon';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { translationLanguageName } from '../languages/translation-preference';
import { colors, fontSize, radius, spacing } from '../theme';
import { appleTranslation } from '../translation/apple-translation';
import { useAiTranslation } from '../translation/use-ai-translation';
import TranslationField from '../translation/TranslationField';
import { useWordTranslation } from '../translation/use-word-translation';
import CardExtras from './CardExtras';
import { deleteImageFiles } from '../media/media-store';
import { exampleError, materialChanges, resetExampleWord, type CardMaterials } from './card-materials';
import type { EditableWord, UpdateVocabularyItem, VocabularyRepository } from './vocabulary';

type Props = {
  deck: Pick<Deck, 'id' | 'targetLanguage' | 'translationLanguage'>;
  loadMaterials: VocabularyRepository['materials'];
  original?: EditableWord;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  session?: DraftSession;
  onSave: (words: UpdateVocabularyItem[], remaining: Row[]) => void;
};

function makeRow(id: number, item?: EditableWord) {
  return {
    id, text: item?.text ?? '', translation: item?.translation ?? '',
    reading: item?.reading ?? '', meaningNote: item?.meaningNote ?? '',
    alternatives: item?.acceptedAnswers.join('\n') ?? '',
    expanded: false, machine: false, revision: 0, translatedBy: undefined as string | undefined,
  };
}

export default function WordEditor({ deck, loadMaterials, original, session, saving, error, onClose, onSave }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const restored = session?.initial?.source === 'manual' ? session.initial.rows : undefined;
  const [rows, setRows] = useState<Row[]>(() => restored ?? [makeRow(0, original)]);
  const [materials, setMaterials] = useState<CardMaterials>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!original) return;
    let active = true;
    setLoadError(false);
    loadMaterials(original.id).then(result => {
      if (active) setMaterials(result);
    }).catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [original?.id, loadMaterials, attempt]);
  const nextId = useRef(useMemo(() => restored ? nextRowId(restored) : 1, [restored]));
  const entries = useMemo(() => original ? rows : rows.filter(hasContent), [original, rows]);
  useLayoutEffect(() => {
    if (!original && session && rows !== restored) session.change({ source: 'manual', rows: entries });
  }, [original, rows, entries, session, restored]);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const appended = useRef(false);
  const [focusId, setFocusId] = useState<number>();
  const translations = useRef(new Map<number, ComponentRef<typeof TextInput>>());
  const positions = useRef(new Map<number, number>());
  const [validate, setValidate] = useState(false);
  const translator = useWordTranslation(deck.id, {
    source: deck.targetLanguage, target: deck.translationLanguage,
  }, true);
  const ai = useAiTranslation({ source: deck.targetLanguage, target: deck.translationLanguage }, (originals, translated, operation) => {
    setRows(current => current.map(row => {
      const translation = translated.get(row.id);
      if (!translation || row.translation.trim() || originals.get(row.id)?.revision !== row.revision) return row;
      return { ...row, translation, machine: true, translatedBy: operation };
    }));
  }, operation => setRows(current => current.map(row => row.translatedBy === operation
    ? { ...row, translation: '', translatedBy: undefined, machine: false } : row)));
  const empty = rows.filter(row => row.text.trim() && !row.translation.trim());
  const target = translationLanguageName(deck.translationLanguage, locale);
  const first = rows[0];
  const previous = materials?.examples ?? [];
  const renamed = original && original.text !== first.text.trim();
  const displayedMaterials = renamed && materials
    ? { ...materials, examples: previous.map(resetExampleWord) } : materials;
  const edits = original && materialChanges(first.examples, first.image, previous);
  const dirty = original ? first.text !== original.text || first.translation !== original.translation ||
    first.reading !== (original.reading ?? '') || first.meaningNote !== (original.meaningNote ?? '') ||
    first.alternatives !== original.acceptedAnswers.join('\n') || !!edits?.examples?.length ||
    !!edits?.removedExampleIds?.length || !!exampleError(first.examples, previous) || !!first.image || (first.image === null && !!materials?.image) : entries.length > 0;
  const disabled = saving || translator.busy || ai.busy || !entries.length;

  function change(id: number, patch: Partial<Row>) {
    if (patch.text !== undefined || patch.translation !== undefined) translator.clear(id);
    if (original && patch.image !== undefined && first.image) deleteImageFiles([first.image.name]);
    setRows(current => current.map(row => {
      if (row.id !== id) return row;
      if (patch.text !== undefined || patch.translation !== undefined) {
        row = { ...row, revision: row.revision + 1, translatedBy: undefined };
      }
      if (patch.text !== undefined && patch.text.trim() !== row.text.trim() && row.examples) {
        row = { ...row, examples: row.examples.map(resetExampleWord) };
      }
      if (patch.text !== undefined && row.machine) return { ...row, ...patch, translation: '', machine: false };
      return { ...row, ...patch };
    }));
  }

  function append() {
    appended.current = true;
    const row = makeRow(nextId.current++);
    setFocusId(row.id);
    setRows(current => [...current, row]);
  }

  function remove(row: Row) {
    function discard() {
      translator.clear(row.id);
      positions.current.delete(row.id);
      setRows(current => current.filter(item => item.id !== row.id));
    }
    if (!hasContent(row)) return discard();
    Alert.alert(t("Remove this card?"), row.text.trim() || row.translation.trim(), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Remove"), style: 'destructive', onPress: discard },
    ]);
  }

  function save() {
    if (original && !dirty) return onClose();
    const ready: Row[] = [];
    const remaining: Row[] = [];
    for (const row of entries) {
      if (row.text.trim() && row.translation.trim() && !exampleError(row.examples, previous)) ready.push(row);
      else remaining.push(row);
    }
    const submit = () => onSave(ready.map(({ text, translation, reading, meaningNote, alternatives, examples, image }) => ({
      ...materialChanges(examples, image, previous),
      text, translation, reading, meaningNote, acceptedAnswers: alternatives.split('\n').map(value => value.trim()).filter(Boolean),
    })), remaining);
    if (!remaining.length) return submit();
    setValidate(true);
    scroll.current?.scrollTo({ y: positions.current.get(remaining[0].id) ?? 0 });
    if (ready.length) Alert.alert(t('Add ready entries ({count})', { count: ready.length }),
      t('Incomplete cards will stay in the draft.'), [
        { text: t('Keep editing'), style: 'cancel' },
        { text: t('Add'), onPress: submit },
      ]);
  }

  return <Sheet title={original ? t("Edit card") : t("New cards")} onClose={() => {
    if (original && first.image) deleteImageFiles([first.image.name]);
    onClose();
  }} waitForClose={!original && dirty} dirty={!!original && dirty} closeLabel={original ? undefined : t('Close')} busy={saving}
    headerAction={<Pressable accessibilityRole="button" accessibilityLabel={original ? t("Save changes") : t("Save cards")}
      accessibilityState={{ disabled, busy: saving }} disabled={disabled} onPress={save}
      style={({ pressed }) => [styles.icon, (pressed || disabled) && styles.dimmed]}>
      <View style={styles.save}>
        {saving ? <ActivityIndicator color={colors.surface} /> : <AppIcon name="checkmark" size={18} color={colors.surface} />}
      </View>
    </Pressable>}>
    {ai.sheet}
    {translator.job && <appleTranslation.Task job={translator.job} onUpdate={translator.update} />}
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <ScrollView ref={scroll} onContentSizeChange={() => {
      if (!appended.current) return;
      appended.current = false;
      scroll.current?.scrollToEnd();
    }} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive" contentContainerStyle={styles.content}>
      {rows.map((row, index) => {
        const number = index + 1;
        const showError = validate && (original || hasContent(row)) && (!row.text.trim() || !row.translation.trim());
        const exampleIssue = validate && exampleError(row.examples, previous);
        const translating = translator.busy && translator.rowId === row.id;
        return <View key={row.id} style={styles.row} onLayout={event => {
          positions.current.set(row.id, event.nativeEvent.layout.y);
        }}>
          {!original && rows.length > 1 && <View style={styles.line}>
            <Text accessibilityRole="header" style={styles.number}>{t("Card {value}", { value: number })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Remove card {value} from draft", { value: number })}
              disabled={saving} onPress={() => remove(row)} style={({ pressed }) => [styles.icon, pressed && styles.dimmed]}>
              <AppIcon name="xmark" color={colors.muted} size={16} />
            </Pressable>
          </View>}

          {original && <Text style={styles.detailText}>{t('Word *')}</Text>}
          <TextInput onBlur={session?.checkpoint} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => translations.current.get(row.id)?.focus()}
            value={row.text} editable={!saving} autoCorrect={false} autoCapitalize="none"
            autoFocus={row.id === focusId} accessibilityLabel={t("Word or phrase, card {value}", { value: number })}
            placeholder={t("Word or phrase")} placeholderTextColor={colors.muted}
            style={[styles.input, styles.word, showError && !row.text.trim() && styles.invalid]}
            onChangeText={text => change(row.id, { text })} />

          {original && <Text style={styles.detailText}>{t('Translation *')}</Text>}
          <TranslationField onBlur={session?.checkpoint} ref={input => {
            if (input) translations.current.set(row.id, input);
            else translations.current.delete(row.id);
          }} value={row.translation} editable={!saving} autoCapitalize="none"
            accessibilityLabel={t("Translation, card {value}", { value: number })}
            placeholder={t("Translation")} placeholderTextColor={colors.muted}
            style={[styles.input, showError && !row.translation.trim() && styles.invalid]}
            onChangeText={translation => change(row.id, { translation, machine: false })}
            feedback={translator.rowId === row.id && translator.feedback ? t(translator.feedback) : undefined}
            action={(translator.available || ai.available) ? {
              label: row.text.trim() ? t('Translate “{word}” into {language}', { word: row.text.trim(), language: target }) : t('Translate'),
              busy: translating || ai.quickId === row.id, disabled: saving || ai.busy || translator.busy || !row.text.trim(),
              run: () => ai.choose([row], translator.available ? () =>
                void translator.start(row.id, row.text, target, translation => change(row.id, { translation, machine: true })) : undefined),
            } : undefined} />
          {showError && <Text accessibilityRole="alert" style={styles.warning}>{t("Enter a word and a translation.")}</Text>}
          {renamed && previous.some(example => example.gap) &&
            <Text style={styles.detailText}>{t('Word changed. Check the blanks in your examples.')}</Text>}
          {exampleIssue && <Text accessibilityRole="alert" style={styles.warning}>{t(exampleIssue)}</Text>}
          {original && !materials ? loadError ?
            <Button title={t('Retry loading examples and image')} variant="text" onPress={() => setAttempt(value => value + 1)} />
            : <ActivityIndicator /> :
            <CardExtras row={row} saved={displayedMaterials} language={deck.targetLanguage} target={deck.translationLanguage}
              disabled={saving} checkpoint={session?.checkpoint} change={patch => change(row.id, patch)} />}
        </View>;
      })}
      {!original && <Pressable accessibilityRole="button" onPress={append} disabled={saving}
        style={({ pressed }) => [styles.add, (pressed || saving) && styles.dimmed]}>
        <AppIcon name="plus" size={17} />
        <Text style={styles.addText}>{t("Add another card")}</Text>
      </Pressable>}
      {!original && ai.available && empty.length > 1 && <Button variant="text" disabled={saving || translator.busy || ai.busy}
        title={t('Fill translations ({count})', { count: Math.min(100, empty.length) })} onPress={() => ai.choose(empty)} />}
      {ai.feedback}
      {!ai.available && translator.availability === 'unsupported' && <Text style={styles.detailText}>{t('This language pair is unavailable.')}</Text>}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  content: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  row: { gap: spacing.xs, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginRight: -spacing.sm },
  number: { flexShrink: 1, color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  icon: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  save: { width: 36, height: 36, borderRadius: radius.round, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    minHeight: 48, padding: spacing.sm, fontSize: fontSize.body, color: colors.text },
  word: { fontWeight: '600' },
  detailText: { flexShrink: 1, fontSize: fontSize.caption, color: colors.muted },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    backgroundColor: colors.primarySoft, borderRadius: radius.button, minHeight: 48, padding: spacing.sm },
  addText: { flexShrink: 1, fontSize: fontSize.body, color: colors.primaryDark, fontWeight: '600' },
  invalid: { borderColor: colors.danger },
  warning: { color: colors.danger, fontSize: fontSize.caption },
  error: { padding: spacing.sm, color: colors.danger, textAlign: 'center' },
});
