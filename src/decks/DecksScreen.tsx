import { Sheet } from '../components/Sheet';
import PaperFan from '../components/PaperFan';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Button from '../components/Button';
import { folderRepository } from '../database/folder-repository';
import type { Folder, FolderWithStats } from '../folders/folder';
import type { Message } from '../i18n/messages';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { useStudyDrafts } from '../study/study-drafts';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck, DeckRepository } from './deck';
import { loadDeckCounts, type DeckCounts } from './deck-counts';
import { DeckTransferSheet, libraryAddButtonSize, LibraryIcon, LibraryMenu, SelectionMark } from './library-controls';
import DeckCover, { DeckStamp } from './deck-cover';
import FolderTabs from './folder-tabs';
import ReviewFan from './review-fan';
import LibraryForm, { type LibraryFormState } from './library-form';

type Props = { repository: DeckRepository; folderId?: string; rootAccessory?: ReactNode };
type Transfer = { type: 'move'; ids: string[] } | { type: 'add'; folder: Folder };

const selectionEntrance = FadeInDown.duration(170).reduceMotion(ReduceMotion.System);

export default function DecksScreen({ repository, folderId, rootAccessory }: Props) {
  const router = useRouter();
  const t = useTranslation();
  const { fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const locale = useInterfaceLanguage();
  const drafts = useStudyDrafts();
  const [decks, setDecks] = useState<Deck[]>([]);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [folderPicker, setFolderPicker] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [folderStats, setFolderStats] = useState<Record<string, FolderWithStats>>({});
  const [counts, setCounts] = useState<Record<string, DeckCounts>>({});
  const [loadError, setLoadError] = useState(false);
  const [statisticsError, setStatisticsError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<LibraryFormState | null>(null);
  const [selection, setSelection] = useState<ReadonlySet<string> | null>(null);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Message | null>(null);
  const savingRef = useRef(false);
  const studyPending = useRef(false);

  const refresh = () => setLoadAttempt((value) => value + 1);

  useFocusEffect(useCallback(() => {
    let active = true;
    studyPending.current = false;
    const now = new Date();
    setLoadError(false);
    setStatisticsError(false);

    async function load() {
      try {
        const [items, locations] = await Promise.all([repository.list(), folderRepository.list()]);
        if (!active) return;
        setDecks(items);
        setFolders(locations);
        setLoading(false);
        setSelection((selected) => selected && new Set(items.filter((deck) => selected.has(deck.id)
          && (!folderId || deck.folderId === folderId)).map((deck) => deck.id)));
        if (!locations.length) setFolderStats({});

        const [deckCounts, locationStats] = await Promise.allSettled([
          loadDeckCounts(repository, items, now),
          locations.length ? folderRepository.listWithStats(now) : Promise.resolve([]),
        ]);
        if (!active) return;
        if (deckCounts.status === 'fulfilled') setCounts(deckCounts.value);
        if (locationStats.status === 'fulfilled') {
          setFolderStats(Object.fromEntries(locationStats.value.map((row) => [row.id, row])));
        } else {
          console.error('Failed to load folder statistics:', locationStats.reason);
          setFolderStats({});
          setStatisticsError(true);
        }
      } catch (reason) {
        if (!active) return;
        console.error('Failed to load decks and folders:', reason);
        setLoading(false);
        setLoadError(true);
      }
    }

    void load();
    return () => { active = false; };
  }, [repository, folderId, loadAttempt]));

  const folder = folders.find((item) => item.id === (folderId ?? folderFilter));
  const visibleDecks = folderId || folder ? decks.filter((deck) => deck.folderId === (folder?.id ?? folderId)) : decks;
  const folderDecks = new Map<string, Deck[]>();
  for (const deck of decks) {
    if (!deck.folderId) continue;
    const group = folderDecks.get(deck.folderId) ?? [];
    group.push(deck);
    folderDecks.set(deck.folderId, group);
  }

  const selectedIds = decks.filter(({ id }) => selection?.has(id)).map(({ id }) => id);
  const aggregate = (ids: readonly string[], field: keyof DeckCounts) => {
    const values = ids.map((id) => counts[id]?.[field]);
    if (values.some((value) => value === undefined)) return undefined;
    if (values.some((value) => value === null)) return null;
    return values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  };

  function showForm(next: LibraryFormState) {
    setError(null);
    if (next.kind === 'folder' && Platform.OS === 'ios') {
      promptFolder(next.folder);
      return;
    }
    setForm(next);
  }

  function promptFolder(current?: Folder, message?: string) {
    Alert.prompt(current ? t("Rename folder") : t("New folder"), message, [
      { text: t("Cancel"), style: 'cancel' },
      { text: current ? t("Save name") : t("Create"), onPress: value => {
        const name = value?.trim();
        if (!name) return promptFolder(current, t("Enter a folder name."));
        void saveFolder(name, current?.id);
      } },
    ], 'plain-text', current?.name ?? '');
  }

  function saveFolder(name: string, id?: string) {
    return write(() => id ? folderRepository.rename(id, name) : folderRepository.create(name),
      "Couldn’t save the folder. Try again.", () => setForm(null));
  }

  function showTransfer(next: Transfer) {
    setError(null);
    setTransfer(next);
  }

  function toggle(ids: string[]) {
    setSelection((current) => {
      const next = new Set(current);
      const remove = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (remove) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  }

  function openStudy(ids: string[], folderId?: string) {
    if (!ids.length || studyPending.current) return;
    studyPending.current = true;
    const draftId = drafts.create(folderId ? { type: 'folder', folderId, deckIds: ids } : { type: 'custom', deckIds: ids });
    router.push({ pathname: '/study/[id]', params: { id: draftId } });
  }

  async function write(action: () => Promise<unknown>, errorMessage: Message, after?: () => void) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      await action();
      after?.();
      refresh();
    } catch (reason) {
      console.error('Library update failed:', reason);
      setError(errorMessage);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function confirmDeleteDeck(deck: Deck) {
    Alert.alert(t("Delete deck?"), t("“{name}” and all its words will be deleted.", { name: deck.name }), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => {
        void write(() => repository.remove(deck.id), "Couldn’t delete the deck.");
      } },
    ]);
  }

  function confirmDeleteFolder(location: Folder) {
    Alert.alert(t("Delete folder?"), t("The folder will be deleted. Its decks will return to My decks."), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => {
        void write(() => folderRepository.remove(location.id), "Couldn’t delete the folder.", () => {
          if (folderId === location.id) {
            if (router.canGoBack()) router.back();
            else router.replace('/decks');
          }
        });
      } },
    ]);
  }

  function openDeck(deck: Deck) {
    router.push({ pathname: '/decks/[id]', params: { id: deck.id } });
  }

  function studyFolder(location: Folder) {
    openStudy((folderDecks.get(location.id) ?? []).map(({ id }) => id), location.id);
  }

  function folderActions(location: Folder) {
    const ids = (folderDecks.get(location.id) ?? []).map(({ id }) => id);
    return [
      { label: t("Rename folder"), run: () => showForm({ kind: 'folder', folder: location }) },
      { label: t("Select all decks"), run: () => toggle(ids), disabled: !ids.length },
      { label: t("Delete folder"), run: () => confirmDeleteFolder(location), destructive: true },
    ];
  }

  function countLabel(value: number | null | undefined) {
    return value === undefined ? t("loading…") : value === null ? t("unavailable") : value.toLocaleString(locale);
  }

  function startReview(deck: Deck) {
    router.push({ pathname: '/decks/[id]/review', params: { id: deck.id } });
  }

  function renderDeck({ item: deck }: { item: Deck }) {
    const checked = selection?.has(deck.id) ?? false;
    const { due, words } = counts[deck.id] ?? {};
    const showCover = totalDue === 0 && visibleDecks.length <= 3 && words != null;
    return <View style={showCover ? styles.coverRow : styles.deckCard}>
      <Pressable accessibilityRole={selection ? 'checkbox' : 'button'} accessibilityState={selection ? { checked } : undefined}
        accessibilityLabel={selection ? deck.name : t("Open {name}. Total words: {words}. Due: {due}", {
          name: deck.name, words: countLabel(words), due: countLabel(due),
        })}
        onPress={() => selection ? toggle([deck.id]) : openDeck(deck)}
        style={({ pressed }) => [showCover ? styles.coverLink : styles.deckLink, pressed && styles.pressed]}>
        {showCover ? <DeckCover title={deck.name} languageCode={deck.targetLanguage} deckId={deck.id} color={deck.color}
          wordCount={words} /> : <>
          <DeckStamp id={deck.id} color={deck.color} language={deck.targetLanguage} />
          <View style={styles.deckText}>
            <Text style={styles.deckName}>{deck.name}</Text>
            <Text style={styles.hint}>{languageName(deck.targetLanguage, locale)}
              {typeof words === 'number' && ` · ${t("Cards: {count}", { count: words.toLocaleString(locale) })}`}
            </Text>
          </View>
          <View style={styles.due}>
            {typeof due === 'number' && <LibraryIcon name="clock" size={14} color={due ? colors.primaryDark : colors.muted} />}
            <Text style={[styles.dueText, !due && styles.hint]}>{due?.toLocaleString(locale) ?? '—'}</Text>
          </View>
        </>}
        {selection && <View style={showCover ? styles.coverActions : styles.rowCheck} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SelectionMark checked={checked} />
        </View>}
      </Pressable>
      {!selection && <View style={showCover ? styles.coverActions : styles.deckActions}>
        <LibraryMenu label={t("Actions for {name}", { name: deck.name })} icon="ellipsis" disabled={saving} actions={[
          { label: t("Spaced repetition"), run: () => startReview(deck),
            disabled: counts[deck.id]?.due === 0 },
          { label: t("Edit deck"), run: () => showForm({ kind: 'deck', deck }) },
          { label: t("Move to folder"), run: () => showTransfer({ type: 'move', ids: [deck.id] }), disabled: !folders.length },
          { label: t("Select"), run: () => toggle([deck.id]) },
          { label: t("Delete deck"), run: () => confirmDeleteDeck(deck), destructive: true },
        ]} />
      </View>}
    </View>;
  }

  const summary = folder ? folderStats[folder.id] : undefined;
  const folderIds = folder ? visibleDecks.map(({ id }) => id) : [];
  const allInFolderSelected = folderIds.length > 0 && folderIds.every((id) => selection?.has(id));
  const hasSelectionItems = visibleDecks.length > 0;
  const unavailableFolder = folderId && !folder && !loading && !loadError;
  const selectControl = (hasSelectionItems || selection) && <Pressable accessibilityRole="button"
    accessibilityLabel={t(selection ? "Done" : "Select")}
    accessibilityState={{ selected: selection !== null }}
    onPress={() => setSelection(selection ? null : new Set())}
    style={({ pressed }) => [styles.select, selection && styles.selectionToggle, pressed && styles.pressed]}>
    <LibraryIcon name={selection ? 'checkmark.square.fill' : 'checkmark.square'} size={21} />
  </Pressable>;
  const reviewEntries = visibleDecks.flatMap(deck => {
    const due = counts[deck.id]?.due;
    return due ? [{ deck, due }] : [];
  });
  const totalDue = aggregate(visibleDecks.map(({ id }) => id), 'due');

  const folderPickerButton = !folderId && folders.length > 0 && (
    <Pressable accessibilityRole="button" accessibilityLabel={t("Folders")}
      onPress={() => setFolderPicker(true)} style={({ pressed }) => [styles.select, pressed && styles.pressed]}>
      <LibraryIcon name="folder" size={20} />
    </Pressable>
  );

  const listControls = <View style={styles.toolbar}>{selectControl}{folderPickerButton}</View>;

  const addControl = !selection && !unavailableFolder && <LibraryMenu
    label={folderId ? t("Folder actions") : t("Add")} icon={folderId ? 'ellipsis' : 'plus'} prominent={!folderId} disabled={saving || loading}
    actions={folderId && folder ? [
      { label: t("New deck"), run: () => showForm({ kind: 'deck' }) },
      { label: t("Add existing decks"), run: () => showTransfer({ type: 'add', folder }) },
      { label: t("Rename folder"), run: () => showForm({ kind: 'folder', folder }) },
      { label: t("Delete folder"), run: () => confirmDeleteFolder(folder), destructive: true },
    ] : [
      { label: t("New deck"), run: () => showForm({ kind: 'deck' }) },
      { label: t("New folder"), run: () => showForm({ kind: 'folder' }) },
    ]} />;
  const showFloatingAdd = !folderId && !loading && !loadError && Boolean(addControl);
  const addButtonBottom = insets.bottom + spacing.md;
  const listBottomPadding = showFloatingAdd
    ? addButtonBottom + libraryAddButtonSize + spacing.xs
    : spacing.sm + (selection ? 0 : insets.bottom);

  return <>
    {folderId && <Stack.Screen options={{
      title: folder?.name ?? t("Folder"),
      headerRight: addControl ? () => addControl : undefined,
    }} />}
    <SafeAreaView edges={folderId ? ['left', 'right'] : ['top', 'left', 'right']} style={styles.screen}>
    <FlatList data={visibleDecks} renderItem={renderDeck}
      keyExtractor={(deck) => deck.id}
      contentInsetAdjustmentBehavior={folderId ? 'automatic' : 'never'} automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
      contentContainerStyle={[styles.container, { paddingBottom: listBottomPadding }]}
      ListHeaderComponent={
        <View style={styles.header}>
          {!folderId && <>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>mielo<Text style={styles.dot}>.</Text></Text>
              {rootAccessory}
            </View>
            {!loading && !loadError && visibleDecks.length > 0 && typeof totalDue === 'number' &&
              <Text style={styles.hint}>{totalDue ? t("Due today: {count}", { count: totalDue.toLocaleString(locale) }) : t("No cards are due right now.")}</Text>}
            {folders.length > 0 && <FolderTabs folders={folders}
              active={folder?.id ?? null} onSelect={setFolderFilter} />}
          </>}
          {!loading && !loadError && !selection && reviewEntries.length > 0 &&
            <ReviewFan key={folder?.id ?? 'all'} entries={reviewEntries}
              onReview={startReview} />}
          {!folder && !folderId && (decks.length > 0 || folders.length > 0) &&
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.section}>{t("My decks")}</Text>
              {listControls}
            </View>}
          {loading && <Text style={styles.hint}>{t("Loading decks…")}</Text>}
          {loadError && <View>
            <Text accessibilityRole="alert" style={styles.error}>{t("Couldn’t load the library.")}</Text>
            <Button title={t("Try again")} variant="text" align="start" onPress={refresh} />
          </View>}
          {unavailableFolder && <>
            <Text style={styles.hint}>{t("Folder not found.")}</Text>
            <Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} />
          </>}
          {error && !form && !transfer && <Text accessibilityRole="alert" style={styles.error}>{t(error)}</Text>}
          {folder && <>
            <View style={styles.folderToolbar}>
              {selection
                ? <Button title={t(allInFolderSelected ? "Deselect all decks" : "Select all decks")} variant="text" align="start" style={styles.folderStudy}
                  disabled={!folderIds.length} onPress={() => toggle(folderIds)} />
                : <>
                  <Button title={t("Study folder")} variant="text" align="start" style={styles.folderStudy}
                    disabled={!folderIds.length || summary?.wordCount === 0} onPress={() => studyFolder(folder)} />
                  {!folderId && <LibraryMenu label={t("Folder actions")} icon="ellipsis" disabled={saving} actions={[
                    ...folderActions(folder), { label: t("Add existing decks"), run: () => showTransfer({ type: 'add', folder }) },
                  ]} />}
                </>}
              {listControls}
            </View>
            {!selection && visibleDecks.length === 0 && <View style={styles.empty}>
              <Text accessibilityRole="header" style={styles.name}>{t("This folder is empty")}</Text>
              <Button title={t("Create deck")} onPress={() => showForm({ kind: 'deck' })} />
              <Button title={t("Add existing decks")} variant="secondary" onPress={() => showTransfer({ type: 'add', folder })} />
            </View>}
          </>}
          {!folderId && !loading && !loadError && !decks.length && !folders.length && <View style={styles.empty}>
            <PaperFan><Text allowFontScaling={false} style={styles.title}>m<Text style={styles.dot}>.</Text></Text></PaperFan>
            <Text accessibilityRole="header" style={styles.name}>{t("Your decks will appear here")}</Text>
            <Text style={styles.hint}>{t("Create your first deck and add words to study.")}</Text>
          </View>}
        </View>
      }
      ListFooterComponent={(statisticsError || visibleDecks.some((deck) => counts[deck.id]?.due === null || counts[deck.id]?.words === null))
        ? <Button title={t("Refresh counts")} variant="text" onPress={refresh} /> : undefined}
    />
    {showFloatingAdd && <View pointerEvents="box-none" style={[styles.floatingAdd, { bottom: addButtonBottom }]}>
      {addControl}
    </View>}
    </SafeAreaView>
    {form && <LibraryForm form={form} folders={folders} defaultFolder={folder?.id ?? null}
      deckHasWords={form.kind === 'deck' && !!form.deck && counts[form.deck.id]?.words !== 0}
      busy={saving} error={error && t(error)}
      onClose={() => { setForm(null); setError(null); }}
      onSaveDeck={(input, id) => write(() => id ? repository.update(id, input) : repository.create(input),
        "Couldn’t save the deck. Try again.", () => setForm(null))}
      onSaveFolder={saveFolder} />}
    {folderPicker && <Sheet title={t("Folders")} onClose={() => setFolderPicker(false)}>
      <FlatList data={[{ id: null, name: t("All decks") }, ...folders]} keyExtractor={({ id }) => id ?? 'all'} contentContainerStyle={styles.folderPicker}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: (folder?.id ?? null) === item.id }}
          onPress={() => { setFolderFilter(item.id); setFolderPicker(false); }}
          style={({ pressed }) => [styles.folderLink, pressed && styles.pressed]}>
          <LibraryIcon name="folder" size={18} />
          <Text style={styles.folderText}>{item.name}</Text>
          {(folder?.id ?? null) === item.id && <LibraryIcon name="checkmark" size={16} />}
        </Pressable>} />
    </Sheet>}
    {selection && <Animated.View entering={selectionEntrance}>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footer}>
        <View style={styles.footerContent}>
          <Text style={styles.hint} accessibilityLiveRegion="polite">
            {t("Selected decks: {count}", { count: selectedIds.length })} · {t("Total words: {value}", { value: countLabel(aggregate(selectedIds, 'words')) })}
          </Text>
          <View style={[styles.footerActions, fontScale >= 1.5 && styles.stackedFooterActions]}>
            <Button title={t("Study")} style={fontScale < 1.5 ? styles.footerButton : undefined} disabled={!selectedIds.length || aggregate(selectedIds, 'words') === 0}
              onPress={() => openStudy(selectedIds)} />
            <Button title={t("Move to folder…")} style={fontScale < 1.5 ? styles.footerButton : undefined} variant="secondary"
              disabled={!selectedIds.length || !folders.length} onPress={() => showTransfer({ type: 'move', ids: selectedIds })} />
          </View>
        </View>
      </SafeAreaView>
    </Animated.View>}
    {transfer && <DeckTransferSheet transfer={transfer} decks={decks} folders={folders} busy={saving} error={error && t(error)}
      onClose={() => { setTransfer(null); setError(null); }} onMove={(ids, nextFolderId) => write(
        () => repository.moveToFolder(ids, nextFolderId), "Couldn’t move the decks. Try again.",
        () => { setTransfer(null); setSelection(null); },
      )} />}
  </>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingTop: spacing.sm },
  header: { gap: spacing.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  title: { flexShrink: 1, color: colors.text, fontSize: fontSize.title, fontWeight: '800', letterSpacing: -1 },
  dot: { color: colors.orange },
  section: { flexShrink: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700', letterSpacing: -0.5 },
  select: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  folderPicker: { paddingHorizontal: spacing.screen },
  floatingAdd: { position: 'absolute', width: '100%', maxWidth: 640, alignSelf: 'center',
    alignItems: 'flex-end', paddingHorizontal: spacing.screen },
  selectionToggle: { borderRadius: radius.input, backgroundColor: colors.primarySoft },
  folderToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  folderStudy: { flex: 1, paddingStart: 0 },
  folderLink: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: spacing.xs, gap: spacing.sm },
  folderText: { flex: 1, color: colors.text, fontSize: fontSize.body, gap: 4 },
  name: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', flexShrink: 1 },
  empty: { paddingVertical: spacing.screen, gap: spacing.sm, alignItems: 'center' },
  coverRow: { marginVertical: spacing.xs },
  coverLink: { width: '100%' },
  coverActions: { position: 'absolute', top: 2, right: 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  deckCard: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  deckLink: { flex: 1, minHeight: 74, flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.sm },
  deckText: { flex: 1, gap: spacing.xxs },
  deckName: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  deckActions: { marginEnd: -spacing.xs },
  rowCheck: { width: 44, marginEnd: -spacing.xs, marginStart: -spacing.sm, alignItems: 'center', justifyContent: 'center' },
  due: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  dueText: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700', fontVariant: ['tabular-nums'] },
  hint: { color: colors.muted, fontSize: fontSize.caption, flexShrink: 1 },
  error: { color: colors.danger, fontSize: fontSize.body },
  pressed: { opacity: 0.6 },
  footer: { backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footerContent: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.xs },
  footerActions: { flexDirection: 'row', gap: spacing.xs },
  stackedFooterActions: { flexDirection: 'column' },
  footerButton: { flex: 1 },
});
