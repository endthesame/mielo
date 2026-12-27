import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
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
import { DeckTransferSheet, libraryAddButtonSize, LibraryIcon, LibraryMenu, LibrarySheet, SelectionMark } from './library-controls';
import { languageGlyph } from './language-glyph';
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
  const folderTabs = useRef<ComponentRef<typeof ScrollView>>(null);
  const tabOffsets = useRef(new Map<string, number>());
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
    setForm(next);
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

  function renderDeck({ item: deck }: { item: Deck }) {
    const checked = selection?.has(deck.id) ?? false;
    const { due, words } = counts[deck.id] ?? {};
    const glyph = languageGlyph(deck.targetLanguage);
    return <View style={styles.deckCard}>
      <Pressable accessibilityRole={selection ? 'checkbox' : 'button'} accessibilityState={selection ? { checked } : undefined}
        accessibilityLabel={selection ? deck.name : t("Open {name}. Total words: {words}. Due: {due}", {
          name: deck.name, words: countLabel(words), due: countLabel(due),
        })}
        onPress={() => selection ? toggle([deck.id]) : openDeck(deck)}
        style={({ pressed }) => [styles.deckLink, pressed && styles.pressed]}>
        <View style={styles.deckIcon} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {glyph
            ? <Text style={styles.languageGlyph} allowFontScaling={false}>{glyph}</Text>
            : <LibraryIcon name="rectangle.stack" size={18} color={colors.muted} />}
        </View>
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
        {selection && <View style={styles.rowCheck} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SelectionMark checked={checked} />
        </View>}
      </Pressable>
      {!selection && <View style={styles.deckActions}>
        <LibraryMenu label={t("Actions for {name}", { name: deck.name })} icon="ellipsis" disabled={saving} actions={[
          { label: t("Spaced repetition"), run: () => router.push({ pathname: '/decks/[id]/review', params: { id: deck.id } }),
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
  const hasSelectionItems = folderId ? visibleDecks.length > 0 : decks.length > 0;
  const unavailableFolder = folderId && !folder && !loading && !loadError;
  const selectControl = (hasSelectionItems || selection) && !form && <Pressable accessibilityRole="button"
    accessibilityLabel={t(selection ? "Done" : "Select")}
    accessibilityState={{ selected: selection !== null }}
    onPress={() => setSelection(selection ? null : new Set())}
    style={({ pressed }) => [styles.select, selection && styles.selectionToggle, pressed && styles.pressed]}>
    <LibraryIcon name={selection ? 'checkmark.square.fill' : 'checkmark.square'} size={21} />
  </Pressable>;
  const totalDue = aggregate(decks.map(({ id }) => id), 'due');

  function openFolderFromPicker(id: string) {
    setFolderFilter(id);
    setFolderPicker(false);
    const offset = tabOffsets.current.get(id);
    if (offset !== undefined) folderTabs.current?.scrollTo({ x: Math.max(0, offset - spacing.xs), animated: true });
  }

  function folderTab(id: string | null, label: string) {
    const selected = (folder?.id ?? null) === id;
    return <Pressable key={id ?? 'all'} accessibilityRole="tab" accessibilityState={{ selected }}
      accessibilityLabel={label} onPress={() => setFolderFilter(id)}
      onLayout={(event) => tabOffsets.current.set(id ?? 'all', event.nativeEvent.layout.x)}
      style={({ pressed }) => [styles.tab, selected && styles.activeTab, pressed && styles.pressed]}>
      <Text numberOfLines={1} style={[styles.tabText, selected && styles.activeTabText]}>{label}</Text>
    </Pressable>;
  }
  const addControl = !selection && !form && !unavailableFolder && <LibraryMenu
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
    <Stack.Screen options={{
      title: folder?.name ?? (folderId ? t("Folder") : t("My decks")),
      headerShown: Boolean(folderId),
      headerRight: folderId && !form ? () => <View style={styles.toolbar}>{selectControl}{addControl}</View> : undefined,
    }} />
    <SafeAreaView edges={folderId ? ['left', 'right'] : ['top', 'left', 'right']} style={styles.screen}>
    <FlatList data={form ? [] : visibleDecks} renderItem={renderDeck}
      keyExtractor={(deck) => deck.id}
      contentInsetAdjustmentBehavior={folderId ? 'automatic' : 'never'} automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive"
      contentContainerStyle={[styles.container, { paddingBottom: listBottomPadding }]}
      ListHeaderComponent={
        <View style={styles.header}>
          {!folderId && <>
            <View style={styles.titleRow}>
              <Text accessibilityRole="header" style={styles.title}>{t("My decks")}<Text style={styles.dot}>.</Text></Text>
              {!form && rootAccessory}
            </View>
            {!loading && !loadError && typeof totalDue === 'number' && decks.length > 0 &&
              <Text style={styles.hint}>{totalDue ? t("Due today: {count}", { count: totalDue.toLocaleString(locale) }) : t("No cards are due right now.")}</Text>}
            {!form && (folders.length > 0 || hasSelectionItems) && <View style={styles.folderBar}>
              <ScrollView ref={folderTabs} horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="handled"
                style={styles.tabScroll} contentContainerStyle={styles.tabs}>
                {folderTab(null, t("All decks"))}
                {folders.map((location) => folderTab(location.id, location.name))}
              </ScrollView>
              {folders.length > 3 && <Pressable accessibilityRole="button" accessibilityLabel={t("Folders")}
                onPress={() => setFolderPicker(true)} style={({ pressed }) => [styles.select, pressed && styles.pressed]}>
                <LibraryIcon name="folder" size={20} />
              </Pressable>}
              {selectControl}
            </View>}
          </>}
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
          {form && <LibraryForm form={form} folders={folders} defaultFolder={folder?.id ?? null}
            deckHasWords={form.kind === 'deck' && !!form.deck && counts[form.deck.id]?.words !== 0}
            busy={saving} error={error && t(error)}
            onClose={() => { setForm(null); setError(null); }}
            onSaveDeck={(input, id) => write(() => id ? repository.update(id, input) : repository.create(input),
              "Couldn’t save the deck. Try again.", () => setForm(null))}
            onSaveFolder={(name, id) => write(() => id ? folderRepository.rename(id, name) : folderRepository.create(name),
              "Couldn’t save the folder. Try again.", () => setForm(null))} />}
          {folder && !form && <>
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
            </View>
            {!selection && visibleDecks.length === 0 && <View style={styles.empty}>
              <Text accessibilityRole="header" style={styles.name}>{t("This folder is empty")}</Text>
              <Button title={t("Create deck")} onPress={() => showForm({ kind: 'deck' })} />
              <Button title={t("Add existing decks")} variant="secondary" onPress={() => showTransfer({ type: 'add', folder })} />
            </View>}
          </>}
          {!folderId && !loading && !loadError && !form && !decks.length && !folders.length && <View style={styles.empty}>
            <View style={styles.folderIcon}><LibraryIcon name="rectangle.stack" /></View>
            <Text accessibilityRole="header" style={styles.name}>{t("Your decks will appear here")}</Text>
            <Text style={styles.hint}>{t("Create your first deck and add words to study.")}</Text>
          </View>}
        </View>
      }
      ListFooterComponent={!form && (statisticsError || visibleDecks.some((deck) => counts[deck.id]?.due === null || counts[deck.id]?.words === null))
        ? <Button title={t("Refresh counts")} variant="text" onPress={refresh} /> : undefined}
    />
    {showFloatingAdd && <View pointerEvents="box-none" style={[styles.floatingAdd, { bottom: addButtonBottom }]}>
      {addControl}
    </View>}
    </SafeAreaView>
    {folderPicker && <LibrarySheet title={t("Folders")} onClose={() => setFolderPicker(false)}>
      <FlatList data={folders} keyExtractor={({ id }) => id} contentContainerStyle={styles.folderPicker}
        renderItem={({ item }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: folder?.id === item.id }}
          onPress={() => openFolderFromPicker(item.id)}
          style={({ pressed }) => [styles.folderLink, pressed && styles.pressed]}>
          <LibraryIcon name="folder" size={18} />
          <Text style={styles.folderText}>{item.name}</Text>
          {folder?.id === item.id && <LibraryIcon name="checkmark" size={16} />}
        </Pressable>} />
    </LibrarySheet>}
    {selection && !form && <Animated.View entering={selectionEntrance}>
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
  dot: { color: colors.primary },
  folderBar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, marginTop: spacing.sm },
  tabScroll: { flex: 1 },
  tabs: { gap: spacing.md },
  tab: { minHeight: 44, maxWidth: 190, justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  activeTab: { borderBottomColor: colors.primary },
  tabText: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600' },
  activeTabText: { color: colors.primaryDark, fontWeight: '700' },
  select: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'center' },
  folderPicker: { paddingHorizontal: spacing.screen },
  floatingAdd: { position: 'absolute', width: '100%', maxWidth: 640, alignSelf: 'center',
    alignItems: 'flex-end', paddingHorizontal: spacing.screen },
  selectionToggle: { borderRadius: radius.input, backgroundColor: colors.softBlue },
  folderToolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  folderStudy: { flexShrink: 1, paddingStart: 0 },
  folderLink: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingVertical: spacing.xs, gap: spacing.sm },
  folderIcon: { width: 40, height: 40, borderRadius: radius.input, backgroundColor: colors.softBlue, alignItems: 'center', justifyContent: 'center' },
  folderText: { flex: 1, color: colors.text, fontSize: fontSize.body, gap: 4 },
  name: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', flexShrink: 1 },
  empty: { paddingVertical: spacing.lg, gap: spacing.sm },
  deckCard: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  deckLink: { flex: 1, minHeight: 74, flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.sm },
  deckIcon: { width: 40, height: 40, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
    borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  languageGlyph: { color: colors.muted, fontSize: fontSize.heading, fontWeight: '800' },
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
