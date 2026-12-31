import { useCardDraft } from './drafts/use-card-draft';
import type { ManualRow } from './drafts/draft';
import RoundControls from '../review/RoundControls';
import { useStudyLoad } from '../review/use-study-load';
import { readBudget } from '../review/review-repository';
import type { ReviewStart } from '../review/study-load';
import { useAi } from '../ai/connection';
import { useTranslation } from '../i18n/use-translation';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Alert, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import DeckCover from '../decks/deck-cover';
import { AppIcon } from '@/components/AppIcon';
import { IconMenu } from '@/components/IconMenu';
import ModeRow from '../study/mode-row';
import type { Deck, DeckRepository } from '../decks/deck';
import type { UpdateVocabularyItem, VocabularyItem, VocabularyRepository } from './vocabulary';
import { usePhotoSupport } from './import/photo/use-photo-session';
import ImportWords, { type ImportHandle, type ImportSource } from './import/ImportWords';
import { colors, spacing, radius, fontSize } from '../theme';
import EditCardSheet from './EditCardSheet';
import WordEditor from './WordEditor';
import Button from '../components/Button';
import EmptyCollection from '../components/EmptyCollection';
import { usePreventRemove } from 'expo-router/react-navigation';
import type { ReviewMode } from '../review/review';
import ClozeLaunchRow from '../cloze/cloze-launch-row';
import QuizLaunchRow from '../quiz/quiz-launch-row';

type Props = { deck: Deck; repository: VocabularyRepository; getCounts: DeckRepository['getCounts']; onReview: (mode: ReviewMode, start?: ReviewStart) => void; onQuiz: () => void; onCloze: () => void; onFindExamples?: () => void };

export default function VocabularyScreen({ deck, repository, getCounts, onReview, onQuiz, onCloze, onFindExamples }: Props) {
  const t = useTranslation();
  const search = useRef<ComponentRef<typeof TextInput>>(null);
  const [items, setItems] = useState<VocabularyItem[]>([]);
  const [query, setQuery] = useState('');
  const listRef = useRef<FlatList<VocabularyItem>>(null);
  const [editor, setEditor] = useState<VocabularyItem | 'new' | null>(null);
  const ai = useAi();
  const cards = useCardDraft(deck, repository);

  const photoSupport = usePhotoSupport(deck.targetLanguage, ai?.images);
  const importHandle = useRef<ImportHandle>(null);
  const [importSource, setImportSource] = useState<ImportSource>();
  const importOpen = !!importSource;
  const [importBusy, setImportBusy] = useState(false);
  const [importNotice, setImportNotice] = useState("");
  const [importDraft, setImportDraft] = useState(false);
  const { data: stats, retry } = useStudyLoad(useCallback(async (now: Date) => {
    const [counts, budget] = await Promise.all([getCounts(deck.id, now), readBudget(now)]);
    if (!counts) throw new Error('Deck unavailable');
    return { counts, budget, nextAt: counts.nextAt };
  }, [getCounts, deck.id, items.length]), !importOpen);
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

  const onImportBusyChange = useCallback((busy: boolean) => setImportBusy(busy), []);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  usePreventRemove(importOpen || saving || !!editor, () => {
    if (importOpen && !importBusy && !importHandle.current?.back()) closeImport();
  });

  function resumeDraft() {
    Keyboard.dismiss();
    setError(null);
    void cards.resume(source => {
      if (source === 'manual') setEditor('new');
      else {
        setImportSource(source);
        setImportNotice('');
      }
    });
  }

  function addWord() {
    cards.begin();
    Keyboard.dismiss();
    setError(null);
    setEditor('new');
  }

  function openImport(source: ImportSource = 'text') {
    cards.begin();
    setImportSource(source);
    Keyboard.dismiss();
    setImportNotice("");
  }

  function closeImport() {
    if (importBusy) return;
    const close = () => cards.close(() => {
      setImportDraft(false);
      setImportSource(undefined);
    });
    if (!importDraft) return void close();
    Alert.alert(t("Close import?"), t("Unsaved import data will be lost."), [
      { text: t("Continue importing"), style: 'cancel' },
      { text: t("Close"), style: 'destructive', onPress: close },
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

  useEffect(() => repository.subscribeToUpdates(item => {
    if (item.deckId === deck.id) {
      setItems(current => current.map(previous => previous.id === item.id ? item : previous));
    }
  }), [deck.id, repository]);

  async function saveWords(inputs: UpdateVocabularyItem[], remaining: ManualRow[]) {
    if (editor !== 'new' || savingRef.current || loading || loadError) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      if (!cards.session) throw new Error('Missing draft session');
      const added = await cards.session.commit({ source: 'manual', rows: remaining },
        rest => repository.createMany(deck.id, inputs, rest));
      cards.finish();
      setItems(current => [...current, ...added]);
      setEditor(null);
      setWordsOpen(true);
    } catch (err) {
      console.error('Failed to save vocabulary:', err);
      setError(inputs.length > 1 ? t("Couldn’t save the cards. Try again.") : t("Couldn’t save the word. Try again."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function edit(item: VocabularyItem) {
    Keyboard.dismiss();
    setEditor(item);
    setWordsOpen(true);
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
          onPress={() => { setWordsOpen(true); setSearchPending(true); scrollToWords(); }}><AppIcon name="magnifyingglass" size={19} /></Pressable>}
        <IconMenu label={t("Add")} icon="plus" disabled={saving || cards.busy}
        actions={[
          ...(cards.count ? [{ label: t('Continue draft ({count})', { count: cards.count }), run: resumeDraft }] : []),
          { label: t("Add word"), run: addWord },
          ...(photoSupport.available ? [{ label: t('Words from a photo'), run: () => openImport('photo') }] : []),
          { label: t("Import words"), run: () => openImport() },
          ...(ai ? [{ label: t('Create from prompt'), run: () => openImport('generated') }] : []),
          ...(onFindExamples && items.length ? [{ label: t("Find examples"), run: onFindExamples }] : []),
          ...(cards.count ? [{ label: t('Delete draft'), run: cards.discard, destructive: true }] : []),
        ]} /></View>,
    }} />
    <View style={{ flex: 1, display: importOpen ? 'none' : 'flex' }}>
    <FlatList ref={listRef} data={showWords ? visibleItems : []} keyExtractor={(item) => item.id} contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      ListHeaderComponent={<View>
      <DeckCover deckId={deck.id} color={deck.color} title={deck.name} languageCode={deck.targetLanguage}
        progress={stats?.counts.progress} wordCount={loading || loadError ? undefined : items.length} />
      {!!importNotice && <Text accessibilityLiveRegion="polite" style={styles.importNotice}>{importNotice}</Text>}
      {items.length > 0 && <View style={styles.reviewModes}>
        <RoundControls queue={stats} onRetry={retry} disabled={saving} onStart={start => onReview('spaced', start)} />
        <Text accessibilityRole="header" style={styles.label}>{t("Other modes")}</Text>
        <ModeRow title={t("Review all cards")} icon="rectangle.stack" onPress={() => onReview('practice')} disabled={saving} />
        <QuizLaunchRow deckId={deck.id} onStart={onQuiz} disabled={saving || items.length < 2} />
        {items.length < 2 && <Text style={styles.hint}>{t("You need at least two cards with different answers.")}</Text>}
        <ClozeLaunchRow deckId={deck.id} onStart={onCloze} disabled={saving} />
      </View>}
      {items.length > 0 && <View onLayout={(event) => { wordsOffset.current = event.nativeEvent.layout.y; }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: wordsOpen }}
            onPress={() => {
              if (wordsOpen) {
                Keyboard.dismiss();
                setSearchPending(false);
              }
              setWordsOpen(!wordsOpen);
            }}
            style={({ pressed }) => [styles.wordsToggle, pressed && styles.pressed]}>
            <Text style={styles.wordsTitle}>{t("List of words")}</Text>
            <AppIcon name={wordsOpen ? 'chevron.up' : 'chevron.down'} size={13} color={colors.muted} />
          </Pressable>
      </View>}
      {!loading && !loadError && items.length === 0 &&
        <EmptyCollection title={t("No words yet")} hint={t(ai ? 'Tap + to add words or create a set from a prompt.' : "Tap + to add a word or import a list.")} />}
      {showWords && <>
      {items.length > 0 && <View style={styles.deckActions}>
        <Button title={t("Add word")} variant="secondary" onPress={addWord} disabled={loading || saving || cards.busy || loadError} />
        <View style={styles.wordTools}>
          <Button title={t("Import words")} variant="text" onPress={() => openImport()} disabled={loading || saving || cards.busy || loadError} style={styles.toolButton} />
          {onFindExamples && <Button title={t("Find examples")} variant="text" onPress={onFindExamples} disabled={saving} style={styles.toolButton} />}
        </View>
      </View>}
      {error && !editor && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {items.length > 0 && <TextInput ref={search} accessibilityLabel={t("Search words")} style={styles.input} placeholder={t("Search words")} placeholderTextColor={colors.muted} value={query} onChangeText={setQuery} clearButtonMode="while-editing" />}
      </>}
      </View>}
      ListEmptyComponent={loading ? <Text style={styles.hint}>{t("Loading words…")}</Text> : loadError ? <>
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load words.")}</Text>
        <Button title={t("Try loading again")} variant="text" onPress={() => setLoadAttempt((value) => value + 1)} />
      </> : showWords && items.length > 0 ? <Text style={styles.hint}>{t("No matches.")}</Text> : undefined}
      renderItem={({ item }) => (
        <View style={styles.word} key={item.id}>
          <View style={styles.wordLine}>
            <View style={styles.wordContent}>
              <Text style={styles.wordText}>{item.text}</Text>
              <Text style={styles.translation}>{item.translation}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t('Edit')} · ${item.text}`}
              disabled={saving} onPress={() => edit(item)}
              style={({ pressed }) => [styles.wordAction, (pressed || saving) && styles.dimmedAction]}>
              <AppIcon name="square.and.pencil" size={18} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`${t('Delete')} · ${item.text}`}
              disabled={saving} onPress={() => confirmRemove(item)}
              style={({ pressed }) => [styles.wordAction, (pressed || saving) && styles.dimmedAction]}>
              <AppIcon name="trash" size={17} color={colors.danger} />
            </Pressable>
          </View>
          {item.reading && <Text style={styles.hint}>{item.reading}</Text>}
          {item.meaningNote && <Text style={styles.hint}>{item.meaningNote}</Text>}
        </View>
      )} />
    </View>
    {editor === 'new' && <WordEditor deck={deck} loadMaterials={repository.materials}
      session={cards.session} saving={saving || cards.busy} error={error} onSave={saveWords}
      onClose={() => {
        void cards.close(() => setEditor(null));
        setError(null);
      }} />}
    {editor && editor !== 'new' && <EditCardSheet deck={deck} original={editor} repository={repository}
      onClose={() => setEditor(null)} />}
    {importOpen && cards.session && <ImportWords ref={importHandle} initialSource={importSource}
      photoSupport={photoSupport} session={cards.session} deckId={deck.id} deckName={deck.name} targetLanguage={deck.targetLanguage}
      translationLanguage={deck.translationLanguage} existingWords={items} repository={repository}
      onComplete={async () => { setItems(await repository.listByDeck(deck.id)); setWordsOpen(true); }} onFinish={message => {
        cards.finish();
        setImportBusy(false);
        setImportDraft(false);
        setImportSource(undefined);
        setImportNotice(message);
      }} onClose={closeImport} onBusyChange={onImportBusyChange} onDraftChange={setImportDraft} />}
    </>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  importNotice: { marginTop: spacing.sm, color: colors.success, fontSize: fontSize.body },
  reviewModes: { marginTop: spacing.md, marginBottom: spacing.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  search: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  deckActions: { gap: spacing.xs, marginBottom: spacing.xs },
  wordTools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  toolButton: { paddingHorizontal: spacing.xs },
  wordsToggle: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm,
    minHeight: 48, marginVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  wordsTitle: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', flexShrink: 1 },
  label: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', marginBottom: 4, marginTop: 20 },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, minHeight: 48, padding: spacing.sm, marginBottom: spacing.md, fontSize: fontSize.body, color: colors.text },
  error: { color: colors.danger, marginBottom: 12 },
  wordLine: { flexDirection: 'row', alignItems: 'center', marginRight: -spacing.sm },
  wordContent: { flex: 1, paddingRight: spacing.xs },
  wordAction: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  dimmedAction: { opacity: 0.45 },
  hint: { color: colors.muted, marginVertical: 6, lineHeight: 20 }, word: { paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  translation: { color: colors.muted, fontSize: fontSize.caption, marginTop: spacing.xxs },
  wordText: { fontSize: fontSize.body, color: colors.text, fontWeight: '600' },
});
