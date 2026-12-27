import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Stack, useFocusEffect } from 'expo-router';
import DeckCover from '../decks/deck-cover';
import { LibraryIcon, LibraryMenu } from '../decks/library-controls';
import ModeRow from '../study/mode-row';
import type { Deck, DeckRepository } from '../decks/deck';
import type { VocabularyItem, VocabularyRepository } from './vocabulary';
import Examples, { type ExampleDraft } from './Examples';
import WordImage from '../media/WordImage';
import ImportWords from './import/ImportWords';
import { colors, spacing, radius, fontSize } from '../theme';
import { EditorSheet } from '../components/Sheet';
import Button from '../components/Button';
import { usePreventRemove } from 'expo-router/react-navigation';
import type { ReviewMode } from '../review/review';
import QuizLaunchRow from '../quiz/quiz-launch-row';
import TranslationField from '../translation/TranslationField';
import { appleTranslation } from '../translation/apple-translation';
import { useWordTranslation } from '../translation/use-word-translation';
import { translationLanguageName } from '../languages/translation-preference';

type Props = { deck: Deck; repository: VocabularyRepository; countDue: DeckRepository['countDue']; onReview: (mode: ReviewMode) => void; onQuiz: () => void; onCloze: () => void; onFindExamples?: () => void };

export default function VocabularyScreen({ deck, repository, countDue, onReview, onQuiz, onCloze, onFindExamples }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { width, fontScale } = useWindowDimensions();
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const [items, setItems] = useState<VocabularyItem[]>([]);
  const [text, setText] = useState('');
  const [reading, setReading] = useState('');
  const [note, setNote] = useState('');
  const [alternatives, setAlternatives] = useState('');
  const [query, setQuery] = useState('');
  const listRef = useRef<FlatList<VocabularyItem>>(null);
  const [drafts, setDrafts] = useState<Record<string, ExampleDraft>>({});
  const [exampleRevisions, setExampleRevisions] = useState<Record<string, number>>({});
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [examplesFor, setExamplesFor] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const translationField = useWordTranslation(deck.id, {
    source: deck.targetLanguage, target: deck.translationLanguage,
  }, formOpen && !editingId && !importOpen);
  const { value: translation, edit: setTranslation } = translationField;
  const translationTarget = translationLanguageName(deck.translationLanguage, locale);
  const [importBusy, setImportBusy] = useState(false);
  const [importNotice, setImportNotice] = useState("");
  const [importDraft, setImportDraft] = useState(false);
  const [due, setDue] = useState<number | null>();
  useEffect(() => {
    if (!importNotice) return;
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [importNotice]);
  const wordsOffset = useRef(0);
  const [wordsOpen, setWordsOpen] = useState(false);
  const [searchPending, setSearchPending] = useState(false);
  const showWords = wordsOpen || items.length === 0;
  useEffect(() => {
    if (!searchPending || !showWords) return;
    const frame = requestAnimationFrame(() => {
      search.current?.focus();
      setSearchPending(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [searchPending, showWords]);

  useFocusEffect(useCallback(() => {
    let active = true;
    countDue(deck.id, new Date()).then((count) => {
      if (active) setDue(count);
    }).catch((error) => {
      console.warn('Could not load the due count:', error);
      if (active) setDue(null);
    });
    return () => { active = false; };
  }, [countDue, deck.id, items.length]));

  const onImportBusyChange = useCallback((busy: boolean) => setImportBusy(busy), []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const original = editingId ? items.find(item => item.id === editingId) : undefined;
  const hasDraft = formOpen && (text !== (original?.text ?? '') || translation !== (original?.translation ?? '') ||
    reading !== (original?.reading ?? '') || note !== (original?.meaningNote ?? '') ||
    alternatives !== (original?.acceptedAnswers.join('\n') ?? ''));
  usePreventRemove(importOpen || saving || formOpen, () => {
    if (importOpen && !importBusy) closeImport();
  });

  function closeEditor() {
    setText(''); setTranslation(''); setReading(''); setNote(''); setAlternatives('');
    setEditingId(null); setFormOpen(false); setError(null);
  }

  function addWord() {
    Keyboard.dismiss();
    setError(null);
    setFormOpen(true);
  }

  function openImport() {
    Keyboard.dismiss();
    setImportNotice("");
    setImportOpen(true);
  }

  function closeImport() {
    if (importBusy) return;
    if (!importDraft) { setImportOpen(false); return; }
    Alert.alert(t("Close import?"), t("Unsaved import data will be lost."), [
      { text: t("Continue importing"), style: 'cancel' },
      { text: t("Close"), style: 'destructive', onPress: () => { setImportDraft(false); setImportOpen(false); } },
    ]);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    repository.listByDeck(deck.id).then((result) => {
      if (active) setItems(result);
    }).catch((err) => {
      console.error('Failed to load vocabulary:', err);
      if (active) setLoadError(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [deck.id, loadAttempt, repository]);

  async function createWord() {
    if (savingRef.current || loading || loadError) return;
    if (!text.trim() || !translation.trim()) {
      setError(t("Enter a word and a translation."));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const input = { text, translation, reading, meaningNote: note, acceptedAnswers: alternatives.split('\n').map((value) => value.trim()).filter(Boolean) };
      const item = editingId ? await repository.update(editingId, input) : await repository.create({ deckId: deck.id, ...input });
      setItems((current) => editingId ? current.map((previous) => previous.id === item.id ? item : previous) : [...current, item]);
      closeEditor();
      setWordsOpen(true);
    } catch (err) {
      console.error('Failed to save vocabulary:', err);
      setError(t("Couldn’t save the word. Try again."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function edit(item: VocabularyItem) {
    setEditingId(item.id); setFormOpen(true); setWordsOpen(true);
    Keyboard.dismiss();
    setText(item.text); setTranslation(item.translation); setReading(item.reading ?? ''); setNote(item.meaningNote ?? '');
    setAlternatives(item.acceptedAnswers.join('\n'));
    setError(null);
  }

  function confirmRemove(item: VocabularyItem) {
    Alert.alert(t("Delete word?"), t("“{text}” and its card will be deleted.", { text: item.text }), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: async () => {
        if (savingRef.current) return;
        savingRef.current = true;
        setSaving(true);
        try {
          await repository.remove(item.id);
          setItems((current) => current.filter((word) => word.id !== item.id));
          setDrafts((current) => { const next = { ...current }; delete next[item.id]; return next; });
          setExamplesFor((current) => current === item.id ? null : current);
          if (editingId === item.id) { setEditingId(null); setText(''); setTranslation(''); setReading(''); setNote(''); setAlternatives(''); }
          setError(null);
        } catch (err) {
          console.error('Failed to remove vocabulary:', err);
          setError(t("Couldn’t delete the word. Try again."));
        } finally { savingRef.current = false; setSaving(false); }
      } },
    ]);
  }

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return items.filter((item) => [item.text, item.translation, item.reading, item.meaningNote]
      .some((value) => value?.toLocaleLowerCase().includes(normalizedQuery)));
  }, [items, query]);

  function scrollToWords() {
    listRef.current?.scrollToOffset({ offset: wordsOffset.current, animated: true });
  }

  return (
    <>
    <Stack.Screen options={{
      title: importOpen ? t("Import words") : t("Deck"), gestureEnabled: !importOpen && !saving, headerBackVisible: !importBusy && !saving,
      headerRight: importOpen || loading || loadError ? undefined : () =>
        <View key={items.length ? 'search-add' : 'add'} style={[styles.toolbar, { width: items.length ? 88 : 44 }]}>
        {items.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t("Search words")}
          style={({ pressed }) => [styles.search, pressed && styles.pressed]}
          onPress={() => { setWordsOpen(true); setSearchPending(true); scrollToWords(); }}><LibraryIcon name="magnifyingglass" size={19} /></Pressable>}
        <LibraryMenu label={t("Add")} icon="plus" disabled={saving}
        actions={[
          { label: t("Add word"), run: addWord },
          { label: t("Import words"), run: openImport },
          ...(onFindExamples && items.length ? [{ label: t("Find examples"), run: onFindExamples }] : []),
        ]} /></View>,
    }} />
    <View style={{ flex: 1, display: importOpen ? 'none' : 'flex' }}>
    <FlatList ref={listRef} data={showWords ? visibleItems : []} keyExtractor={(item) => item.id} contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      ListHeaderComponent={<View>
      <DeckCover deckId={deck.id} color={deck.color} title={deck.name} languageCode={deck.targetLanguage}
        wordCount={loading || loadError ? undefined : items.length} />
      {!!importNotice && <Text accessibilityLiveRegion="polite" style={styles.importNotice}>{importNotice}</Text>}
      {items.length > 0 && <View style={styles.reviewModes}>
        <View style={[styles.startPanel, width >= 410 && fontScale < 1.4 && styles.inlineStart]}>
          <View style={styles.startSummary}>
            <View style={styles.clock}><LibraryIcon name="clock" size={18} /></View>
            <View style={styles.startText}>
              <Text style={styles.startTitle}>{t("Spaced repetition")}</Text>
              <Text style={styles.startHint}>{due === 0 ? t("No cards are due right now.") : typeof due === 'number' ? t("Due today: {count}", { count: due }) : t(due === null ? "unavailable" : "loading…")}</Text>
            </View>
          </View>
          <Button title={t("Start review")} onPress={() => onReview('spaced')} disabled={saving || due === 0} />
        </View>
        <Text accessibilityRole="header" style={styles.label}>{t("Other modes")}</Text>
        <ModeRow title={t("Review all cards")} icon="rectangle.stack" onPress={() => onReview('practice')} disabled={saving} />
        <QuizLaunchRow deckId={deck.id} onStart={onQuiz} disabled={saving || items.length < 2} />
        <ModeRow title={t("Fill in the blank")} icon="text.alignleft" onPress={onCloze} disabled={saving || items.length < 2} />
        {items.length < 2 && <Text style={styles.hint}>{t("Multiple choice and fill-in-the-blank practice require at least two words.")}</Text>}
      </View>}
      <View onLayout={(event) => { wordsOffset.current = event.nativeEvent.layout.y; }}>
        {items.length > 0
          ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: wordsOpen }}
            onPress={() => {
              if (wordsOpen) {
                Keyboard.dismiss();
                setSearchPending(false);
              }
              setWordsOpen(!wordsOpen);
            }}
            style={({ pressed }) => [styles.wordsToggle, pressed && styles.pressed]}>
            <Text style={styles.wordsTitle}>{t("List of words")}</Text>
            <LibraryIcon name={wordsOpen ? 'chevron.up' : 'chevron.down'} size={13} color={colors.muted} />
          </Pressable>
          : <Text style={styles.label} accessibilityRole="header">{t("Words")}</Text>}
      </View>
      {showWords && <>
      {!loading && !loadError && items.length === 0 && <Text style={styles.hint}>{t("Add your first word or import a list to start reviewing.")}</Text>}
      <View style={styles.deckActions}>
        <Button title={t("Add word")} variant={items.length ? 'secondary' : 'primary'} onPress={addWord} disabled={loading || saving || loadError} />
        <View style={styles.wordTools}>
          <Button title={t("Import words")} variant="text" onPress={openImport} disabled={loading || saving || loadError} style={styles.toolButton} />
          {onFindExamples && items.length > 0 && <Button title={t("Find examples")} variant="text" onPress={onFindExamples} disabled={saving} style={styles.toolButton} />}
        </View>
      </View>
      {error && !formOpen && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {items.length > 0 && <TextInput ref={search} accessibilityLabel={t("Search words")} style={styles.input} placeholder={t("Search words")} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} clearButtonMode="while-editing" />}
      </>}
      </View>}
      ListEmptyComponent={loading ? <Text style={styles.hint}>{t("Loading words…")}</Text> : loadError ? <>
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load words.")}</Text>
        <Button title={t("Try loading again")} variant="text" onPress={() => setLoadAttempt((value) => value + 1)} />
      </> : showWords && items.length > 0 ? <Text style={styles.hint}>{t("No matches.")}</Text> : undefined}
      renderItem={({ item }) => (
        <View style={styles.word} key={item.id}>
          <Text style={styles.wordText}>{item.text}</Text>
          <Text style={styles.translation}>{item.translation}</Text>
          {item.reading && <Text style={styles.hint}>{item.reading}</Text>}
          {item.meaningNote && <Text style={styles.hint}>{item.meaningNote}</Text>}
          <View style={styles.actions}>
            <Pressable style={({ pressed }) => ({ opacity: saving ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" onPress={() => edit(item)} disabled={saving}><Text style={styles.action}>{t("Edit")}</Text></Pressable>
            <Pressable style={({ pressed }) => ({ opacity: saving ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" onPress={() => confirmRemove(item)} disabled={saving}><Text style={[styles.action, styles.errorAction]}>{t("Delete")}</Text></Pressable>
            <Pressable style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" accessibilityState={{ expanded: examplesFor === item.id }} onPress={() => setExamplesFor(examplesFor === item.id ? null : item.id)}><Text style={styles.action}>{examplesFor === item.id ? t("Hide materials") : t("Materials")}</Text></Pressable>
          </View>
          {examplesFor === item.id && <><WordImage wordId={item.id} revision={exampleRevisions[item.id] ?? 0} onChanged={() => setExampleRevisions((current) => ({ ...current, [item.id]: (current[item.id] ?? 0) + 1 }))} /><Examples wordId={item.id} word={item.text} language={deck.targetLanguage} revision={exampleRevisions[item.id] ?? 0} onChanged={() => setExampleRevisions((current) => ({ ...current, [item.id]: (current[item.id] ?? 0) + 1 }))} draft={drafts[item.id] ?? { text: '', translation: '' }} onDraftChange={(draft) => setDrafts((current) => ({ ...current, [item.id]: draft }))} onSaved={(saved) => { setExampleRevisions((current) => ({ ...current, [item.id]: (current[item.id] ?? 0) + 1 })); setDrafts((current) => {
            const draft = current[item.id];
            if (!draft || draft.text !== saved.text || draft.translation !== saved.translation) return current;
            const next = { ...current }; delete next[item.id]; return next;
          }); }} /></>}
        </View>
      )} />
    </View>
    {formOpen && <EditorSheet title={editingId ? t("Edit word") : t("Add word")}
      busy={saving} dirty={hasDraft} onClose={closeEditor}>
      {translationField.job && <appleTranslation.Task job={translationField.job} onUpdate={translationField.update} />}
      <Text style={styles.fieldLabel}>{t("Word *")}</Text><TextInput accessibilityLabel={t("Word or phrase, required")} style={styles.input} value={text}
        onChangeText={value => { translationField.sourceChanged(); setText(value); }} editable={!saving} />
      <View style={styles.translationField}><Text style={styles.fieldLabel}>{t("Translation *")}</Text><TranslationField accessibilityLabel={t("Translation, required")}
        style={[styles.input, { marginBottom: 0 }]} value={translation} onChangeText={setTranslation} editable={!saving}
        feedback={translationField.feedback ? t(translationField.feedback) : undefined}
        action={!editingId && translationField.available ? {
          label: text.trim() ? t('Translate “{word}” into {language}', { word: text.trim(), language: translationTarget }) : t('Translate'),
          busy: translationField.busy, disabled: saving || !text.trim(), run: () => { void translationField.start(text, translationTarget); },
        } : undefined} /></View>
      <Text style={styles.fieldLabel}>{t("Reading")}</Text><TextInput accessibilityLabel={t("Reading")} style={styles.input} value={reading} onChangeText={setReading} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Note")}</Text><TextInput accessibilityLabel={t("Note")} style={styles.input} value={note} onChangeText={setNote} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Other accepted answers")}</Text><TextInput accessibilityLabel={t("Other accepted answers")} style={styles.input} placeholderTextColor={colors.muted} placeholder={t("One per line")} value={alternatives} onChangeText={setAlternatives} editable={!saving} multiline />
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Button title={saving ? t("Saving…") : editingId ? t("Save changes") : t("Add word")} onPress={createWord} disabled={loading || loadError} busy={saving} style={styles.mainButton} />
    </EditorSheet>}
    {importOpen && <ImportWords deckId={deck.id} deckName={deck.name} targetLanguage={deck.targetLanguage}
      translationLanguage={deck.translationLanguage} existingWords={items.map((item) => item.text)} repository={repository}
      onComplete={async () => { setItems(await repository.listByDeck(deck.id)); setWordsOpen(true); }} onFinish={message => {
        setImportBusy(false);
        setImportDraft(false);
        setImportOpen(false);
        setImportNotice(message);
      }} onClose={closeImport} onBusyChange={onImportBusyChange} onDraftChange={setImportDraft} />}
    </>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  importNotice: { marginTop: spacing.sm, color: colors.success, fontSize: fontSize.body },
  reviewModes: { marginTop: spacing.md, marginBottom: spacing.sm },
  startPanel: { paddingVertical: spacing.xs, gap: spacing.md },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  search: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  inlineStart: { flexDirection: 'row', alignItems: 'center' },
  startSummary: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  startText: { flex: 1, gap: spacing.xxs },
  startTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  startHint: { color: colors.muted, fontSize: fontSize.caption },
  clock: { width: 38, height: 38, borderRadius: radius.round, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  deckActions: { gap: spacing.xs, marginBottom: spacing.xs },
  wordTools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  toolButton: { paddingHorizontal: spacing.xs },
  wordsToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm,
    minHeight: 48, marginVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  wordsTitle: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', flexShrink: 1 },
  label: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', marginBottom: 4, marginTop: 20 }, fieldLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, minHeight: 48, padding: spacing.sm, marginBottom: spacing.md, fontSize: fontSize.body, color: colors.text },
  translationField: { marginBottom: spacing.md },
  mainButton: { marginTop: spacing.sm },
  error: { color: colors.danger, marginBottom: 12 },
  errorAction: { color: colors.danger },
  hint: { color: colors.muted, marginVertical: 6, lineHeight: 20 }, word: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  translation: { color: colors.muted, fontSize: fontSize.caption, marginTop: spacing.xxs },
  wordText: { fontSize: fontSize.body, color: colors.text, fontWeight: '600' }, actions: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md, rowGap: spacing.xxs, marginTop: spacing.xxs }, action: { color: colors.primaryDark, fontWeight: '600', paddingVertical: 8 },
});
