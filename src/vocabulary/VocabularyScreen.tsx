import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Host, Icon } from '@expo/ui';
import { Stack } from 'expo-router';
import type { Deck } from '../decks/deck';
import type { VocabularyItem, VocabularyRepository } from './vocabulary';
import Examples, { type ExampleDraft } from './Examples';
import WordImage from '../media/WordImage';
import ImportWords from './import/ImportWords';
import { colors, spacing, radius, fontSize } from '../theme';
import Button from '../components/Button';
import { languageName } from '../languages/languages';
import { usePreventRemove } from 'expo-router/react-navigation';
import type { ReviewMode } from '../review/review';
import QuizLaunchRow from '../quiz/quiz-launch-row';

type Props = { deck: Deck; repository: VocabularyRepository; onReview: (mode: ReviewMode) => void; onQuiz: () => void; onCloze: () => void; onFindExamples?: () => void };

export default function VocabularyScreen({ deck, repository, onReview, onQuiz, onCloze, onFindExamples }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const [items, setItems] = useState<VocabularyItem[]>([]);
  const [text, setText] = useState('');
  const [translation, setTranslation] = useState('');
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
  const [importBusy, setImportBusy] = useState(false);
  const [importDraft, setImportDraft] = useState(false);
  const [extraModesOpen, setExtraModesOpen] = useState(false);
  const onImportBusyChange = useCallback((busy: boolean) => setImportBusy(busy), []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const hasDraft = formOpen && [text, translation, reading, note, alternatives].some((value) => value.trim() !== '');
  usePreventRemove(importOpen || saving || hasDraft, ({ repeat }) => {
    if (saving || importBusy) return;
    if (importOpen) { closeImport(); return; }
    Alert.alert(t("Close editor?"), t("Unsaved changes will be lost."), [
      { text: t("Keep editing"), style: 'cancel' },
      { text: t("Close"), style: 'destructive', onPress: repeat },
    ]);
  });

  function closeImport() {
    if (importBusy) return;
    if (!importDraft) { setImportOpen(false); return; }
    Alert.alert(t("Close import?"), t("Your entered text will be lost."), [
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
      setText(''); setTranslation(''); setReading(''); setNote(''); setAlternatives('');
      setEditingId(null); setFormOpen(false);
    } catch (err) {
      console.error('Failed to save vocabulary:', err);
      setError(t("Couldn’t save the word. Try again."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function edit(item: VocabularyItem) {
    setEditingId(item.id); setFormOpen(true);
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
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

  return (
    <>
    <Stack.Screen options={{ title: importOpen ? t("Import words") : t("Deck"), gestureEnabled: !importOpen && !saving, headerBackVisible: !importBusy && !saving }} />
    <View style={{ flex: 1, display: importOpen ? 'none' : 'flex' }}>
    <FlatList ref={listRef} data={visibleItems} keyExtractor={(item) => item.id} contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      ListHeaderComponent={<View>
      <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={2}>{deck.name}</Text>
      <Text style={styles.language}>{languageName(deck.targetLanguage, locale)}</Text>
      {items.length > 0 && <View style={styles.reviewModes}>
        <Button title={t("Spaced repetition")} align="start" onPress={() => onReview('spaced')} disabled={saving} />
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: extraModesOpen }}
          onPress={() => setExtraModesOpen((open) => !open)}
          style={({ pressed }) => [styles.disclosure, pressed && styles.pressed]}>
          <Text style={styles.disclosureLabel}>{t("Other modes")}</Text>
          <Host matchContents pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Icon name={extraModesOpen ? 'chevron.up' : 'chevron.down'} size={14} color={colors.primaryDark} />
          </Host>
        </Pressable>
        {extraModesOpen && <>
          <Button title={t("Review all cards")} variant="secondary" align="start" onPress={() => onReview('practice')} disabled={saving} />
          <QuizLaunchRow deckId={deck.id} onStart={onQuiz} disabled={saving} />
          <Button title={t("Fill in the blank")} variant="secondary" align="start" onPress={onCloze} disabled={saving} />
        </>}
      </View>}
      <Text style={styles.label} accessibilityRole="header">{t("Words")}</Text>
      {!loading && !loadError && items.length === 0 && <Text style={styles.hint}>{t("Add your first word or import a list to start reviewing.")}</Text>}
      {!formOpen && <View style={styles.deckActions}>
        <Button title={t("Add word")} variant={items.length ? 'secondary' : 'primary'} onPress={() => setFormOpen(true)} disabled={loading || saving || loadError} />
        <View style={styles.wordTools}>
          <Button title={t("Import words")} variant="text" onPress={() => setImportOpen(true)} disabled={loading || saving || loadError} style={styles.toolButton} />
          {onFindExamples && items.length > 0 && <Button title={t("Find examples")} variant="text" onPress={onFindExamples} disabled={saving} style={styles.toolButton} />}
        </View>
      </View>}
      {formOpen && <View style={styles.form}><Text style={styles.label}>{editingId ? t("Edit word") : t("Add word")}</Text>
      <Text style={styles.fieldLabel}>{t("Word *")}</Text><TextInput accessibilityLabel={t("Word or phrase, required")} style={styles.input} value={text} onChangeText={setText} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Translation *")}</Text><TextInput accessibilityLabel={t("Translation, required")} style={styles.input} value={translation} onChangeText={setTranslation} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Reading")}</Text><TextInput accessibilityLabel={t("Reading")} style={styles.input} value={reading} onChangeText={setReading} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Note")}</Text><TextInput accessibilityLabel={t("Note")} style={styles.input} value={note} onChangeText={setNote} editable={!saving} />
      <Text style={styles.fieldLabel}>{t("Other accepted answers")}</Text><TextInput accessibilityLabel={t("Other accepted answers")} style={styles.input} placeholder={t("One per line")} value={alternatives} onChangeText={setAlternatives} editable={!saving} multiline />
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Button title={saving ? t("Saving…") : editingId ? t("Save changes") : t("Add word")} onPress={createWord} disabled={loading || loadError} busy={saving} style={styles.mainButton} />
      <Pressable style={({ pressed }) => ({ opacity: saving ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" onPress={() => { setEditingId(null); setText(''); setTranslation(''); setReading(''); setNote(''); setAlternatives(''); setError(null); setFormOpen(false); }} disabled={saving}><Text style={styles.action}>{t("Cancel editing")}</Text></Pressable></View>}
      {error && !formOpen && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {items.length > 0 && <TextInput accessibilityLabel={t("Search words")} style={styles.input} placeholder={t("Search words")} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} clearButtonMode="while-editing" />}
      </View>}
      ListEmptyComponent={loading ? <Text style={styles.hint}>{t("Loading words…")}</Text> : loadError ? <>
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load words.")}</Text>
        <Button title={t("Try loading again")} variant="text" onPress={() => setLoadAttempt((value) => value + 1)} />
      </> : items.length > 0 ? <Text style={styles.hint}>{t("No matches.")}</Text> : undefined}
      renderItem={({ item }) => (
        <View style={styles.word} key={item.id}>
          <Text style={styles.wordText}>{item.text} — {item.translation}</Text>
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
    {importOpen && <ScrollView contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"><ImportWords deckId={deck.id} existingWords={items.map((item) => item.text)} repository={repository}
      onComplete={async () => { setItems(await repository.listByDeck(deck.id)); }} onClose={closeImport} onBusyChange={onImportBusyChange} onDraftChange={setImportDraft} /></ScrollView>}
    </>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  title: { fontSize: 32, color: colors.text, fontWeight: '800', marginTop: 8 }, language: { color: colors.muted, fontSize: 15, marginTop: 6, marginBottom: 24 },
  reviewModes: { gap: spacing.xs, marginBottom: spacing.sm },
  disclosure: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, alignSelf: 'flex-start', paddingHorizontal: spacing.md },
  disclosureLabel: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600', flexShrink: 1 },
  pressed: { opacity: 0.7 },
  deckActions: { gap: spacing.xs, marginBottom: spacing.xs },
  wordTools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  toolButton: { paddingHorizontal: spacing.xs },
  form: { backgroundColor: colors.surface, borderRadius: radius.card, padding: spacing.lg, marginBottom: 24 },
  label: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 12, marginTop: 12 }, fieldLabel: { color: colors.muted, fontSize: 14, fontWeight: '600', marginBottom: 6 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: 14, marginBottom: 14, fontSize: fontSize.body, color: colors.text },
  mainButton: { marginTop: spacing.sm },
  error: { color: colors.danger, marginBottom: 12 },
  errorAction: { color: colors.danger },
  hint: { color: colors.muted, marginVertical: 6, lineHeight: 20 }, word: { padding: 18, borderRadius: 18, backgroundColor: colors.surface, marginBottom: 10 },
  wordText: { fontSize: 17, color: colors.text, fontWeight: '600' }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, marginTop: 10 }, action: { color: colors.primaryDark, fontWeight: '600', paddingVertical: 8 },
});
