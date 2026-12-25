import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { DeckTransferSheet, LibraryIcon, LibraryMenu, SelectionMark } from './library-controls';
import LibraryForm, { type LibraryFormState } from './library-form';

type Props = { repository: DeckRepository; folderId?: string; rootAccessory?: ReactNode };
type Transfer = { type: 'move'; ids: string[] } | { type: 'add'; folder: Folder };
type Entry = { type: 'heading'; title: string } | { type: 'folder'; folder: Folder } | { type: 'deck'; deck: Deck };

const selectionEntrance = FadeInDown.duration(170).reduceMotion(ReduceMotion.System);

export default function DecksScreen({ repository, folderId, rootAccessory }: Props) {
  const router = useRouter();
  const t = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const locale = useInterfaceLanguage();
  const drafts = useStudyDrafts();
  const [decks, setDecks] = useState<Deck[]>([]);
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

  const folder = folders.find((item) => item.id === folderId);
  const visibleDecks = decks.filter((deck) => deck.folderId === (folderId ?? null));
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
      { label: t("Study folder"), run: () => studyFolder(location), disabled: !ids.length || folderStats[location.id]?.wordCount === 0 },
      { label: t("Rename folder"), run: () => showForm({ kind: 'folder', folder: location }) },
      { label: t("Select"), run: () => toggle(ids), disabled: !ids.length },
      { label: t("Delete folder"), run: () => confirmDeleteFolder(location), destructive: true },
    ];
  }

  function countLabel(value: number | null | undefined) {
    return value === undefined ? t("loading…") : value === null ? t("unavailable") : value.toLocaleString(locale);
  }

  const entries: Entry[] = [];
  if (!form && !folderId && folders.length) {
    entries.push({ type: 'heading', title: t("Folders") });
    for (const location of folders) entries.push({ type: 'folder', folder: location });
    if (visibleDecks.length) entries.push({ type: 'heading', title: t("Decks") });
  }
  if (!form) for (const deck of visibleDecks) entries.push({ type: 'deck', deck });

  function renderEntry({ item }: { item: Entry }) {
    if (item.type === 'heading') return <Text accessibilityRole="header" style={styles.section}>{item.title}</Text>;
    if (item.type === 'folder') {
      const location = item.folder;
      const members = folderDecks.get(location.id) ?? [];
      const memberIds = members.map(({ id }) => id);
      const selectedCount = members.filter(({ id }) => selection?.has(id)).length;
      const checked = selectedCount === 0 ? false : selectedCount === members.length ? true : 'mixed';
      const disabled = selection !== null && !members.length;
      return <View style={[styles.folderRow, checked && styles.selected]}>
        <Pressable accessibilityRole={selection ? 'checkbox' : 'button'} accessibilityState={{ checked: selection ? checked : undefined, disabled }}
          disabled={disabled} onPress={() => selection ? toggle(memberIds) : router.push({ pathname: '/folders/[id]', params: { id: location.id } })}
          style={({ pressed }) => [styles.folderLink, pressed && styles.pressed]}>
          {selection ? <SelectionMark checked={checked} /> : <View style={styles.folderIcon}><LibraryIcon name="folder.fill" /></View>}
          <View style={styles.folderText}>
            <Text style={styles.name}>{location.name}</Text>
            <Text style={styles.hint}>{t("Decks: {count}", { count: members.length })} · {t("Due: {value}", { value: countLabel(folderStats[location.id]?.dueCount ?? (statisticsError ? null : undefined)) })}</Text>
          </View>
          {!selection && <LibraryIcon name="chevron.right" size={13} color={colors.muted} />}
        </Pressable>
        {!selection && <LibraryMenu label={t("Actions for {name}", { name: location.name })} icon="ellipsis" actions={folderActions(location)} disabled={saving} />}
      </View>;
    }
    const deck = item.deck;
    const checked = selection?.has(deck.id) ?? false;
    const due = counts[deck.id]?.due;
    return <View style={[styles.deckCard, checked && styles.selected]}>
      <Pressable accessibilityRole={selection ? 'checkbox' : 'button'} accessibilityState={selection ? { checked } : undefined}
        accessibilityLabel={selection ? deck.name : t("Open {name}. Total words: {words}. Due: {due}", {
          name: deck.name, words: countLabel(counts[deck.id]?.words), due: countLabel(counts[deck.id]?.due),
        })}
        onPress={() => selection ? toggle([deck.id]) : openDeck(deck)}
        style={({ pressed }) => [styles.deckLink, pressed && styles.pressed]}>
        <View style={styles.deckHeader}>
          {selection ? <SelectionMark checked={checked} /> : <View style={styles.deckIcon}><LibraryIcon name="rectangle.stack" size={19} /></View>}
          <Text style={styles.deckLanguage}>{languageName(deck.targetLanguage, locale)}</Text>
        </View>
        <Text style={styles.deckName}>{deck.name}</Text>
        <View style={styles.stats}>
          <Text style={styles.hint}>{t("Total words: {value}", { value: countLabel(counts[deck.id]?.words) })}</Text>
          <Text style={[styles.hint, due != null && due > 0 && styles.dueBadge]}>
            {t("Due: {value}", { value: countLabel(due) })}
          </Text>
        </View>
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
  const hasSelectionItems = folderId ? visibleDecks.length > 0 : decks.length > 0;
  const unavailableFolder = folderId && !folder && !loading && !loadError;
  const selectInList = width < 360 || fontScale >= 1.4;
  const selectControl = (hasSelectionItems || selection) && !form && <Pressable accessibilityRole="button"
    onPress={() => setSelection(selection ? null : new Set())}
    style={({ pressed }) => [styles.select, selectInList && styles.listSelect, pressed && styles.pressed]}>
    <Text style={styles.selectText}>{selection ? t("Done") : t("Select")}</Text>
  </Pressable>;
  const addControl = !selection && !form && !unavailableFolder && <LibraryMenu
    label={folderId ? t("Folder actions") : t("Add")} icon={folderId ? 'ellipsis' : 'plus'} disabled={saving || loading}
    actions={folder ? [
      { label: t("New deck"), run: () => showForm({ kind: 'deck' }) },
      { label: t("Add existing decks"), run: () => showTransfer({ type: 'add', folder }) },
      { label: t("Rename folder"), run: () => showForm({ kind: 'folder', folder }) },
      { label: t("Delete folder"), run: () => confirmDeleteFolder(folder), destructive: true },
    ] : [
      { label: t("New deck"), run: () => showForm({ kind: 'deck' }) },
      { label: t("New folder"), run: () => showForm({ kind: 'folder' }) },
    ]} />;

  return <>
    <Stack.Screen options={{
      title: folder?.name ?? (folderId ? t("Folder") : t("My decks")),
      headerLeft: !folderId && rootAccessory && !form && !selection ? () => rootAccessory : undefined,
      headerRight: form ? undefined :
        () => <View style={styles.toolbar}>{!selectInList && selectControl}{addControl}</View>,
    }} />
    <FlatList data={entries} renderItem={renderEntry}
      keyExtractor={(item) => item.type === 'heading' ? `heading:${item.title}` : item.type === 'folder' ? item.folder.id : item.deck.id}
      contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.container}
      ListHeaderComponent={
        <View style={styles.header}>
          {selectInList && selectControl}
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
          {form && <LibraryForm form={form} folders={folders} defaultFolder={folderId ?? null}
            busy={saving} error={error && t(error)}
            onClose={() => { setForm(null); setError(null); }}
            onSaveDeck={(input, id) => write(() => id ? repository.rename(id, input.name, input.folderId) : repository.create(input),
              "Couldn’t save the deck. Try again.", () => setForm(null))}
            onSaveFolder={(name, id) => write(() => id ? folderRepository.rename(id, name) : folderRepository.create(name),
              "Couldn’t save the folder. Try again.", () => setForm(null))} />}
          {folder && !form && !selection && <View style={styles.folderSummary}>
            <Text style={styles.hint}>{t("Decks: {count}", { count: visibleDecks.length })} · {t("Total words: {value}", { value: countLabel(summary?.wordCount ?? (statisticsError ? null : undefined)) })}
              {' · '}{t("Due: {value}", { value: countLabel(summary?.dueCount ?? (statisticsError ? null : undefined)) })}</Text>
            {visibleDecks.length > 0 ? <>
              <Button title={t("Study folder")} disabled={summary?.wordCount === 0} onPress={() => studyFolder(folder)} />
              {summary?.wordCount === 0 && <Text style={styles.hint}>{t("Add words to a deck to study this folder.")}</Text>}
            </> : <View style={styles.empty}>
              <Text accessibilityRole="header" style={styles.name}>{t("This folder is empty")}</Text>
              <Button title={t("Create deck")} onPress={() => showForm({ kind: 'deck' })} />
              <Button title={t("Add existing decks")} variant="secondary" onPress={() => showTransfer({ type: 'add', folder })} />
            </View>}
          </View>}
          {!folderId && !loading && !loadError && !form && !decks.length && !folders.length && <View style={styles.empty}>
            <View style={styles.folderIcon}><LibraryIcon name="rectangle.stack" /></View>
            <Text accessibilityRole="header" style={styles.name}>{t("Your decks will appear here")}</Text>
            <Text style={styles.hint}>{t("Create your first deck and add words to study.")}</Text>
            <Button title={t("Create deck")} onPress={() => showForm({ kind: 'deck' })} />
          </View>}
        </View>
      }
      ListFooterComponent={!form && (statisticsError || visibleDecks.some((deck) => counts[deck.id]?.due === null || counts[deck.id]?.words === null))
        ? <Button title={t("Refresh counts")} variant="text" onPress={refresh} /> : undefined}
    />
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
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  header: { gap: spacing.sm },
  toolbar: { flexDirection: 'row', alignItems: 'center' },
  select: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.xs, justifyContent: 'center' },
  listSelect: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  folderSummary: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.card, gap: spacing.sm },
  selectText: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
  section: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', marginTop: spacing.xs },
  folderRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.input, paddingEnd: spacing.xs },
  folderLink: { flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: 60, padding: spacing.sm, gap: spacing.sm },
  folderIcon: { width: 40, height: 40, borderRadius: radius.input, backgroundColor: colors.peach, alignItems: 'center', justifyContent: 'center' },
  folderText: { flex: 1, gap: 4 },
  name: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  empty: { backgroundColor: colors.surface, borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  deckCard: { backgroundColor: colors.surface, borderRadius: radius.card, borderBottomWidth: 3, borderBottomColor: colors.border },
  deckLink: { padding: spacing.lg },
  deckHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingEnd: 44 },
  deckIcon: { width: 36, height: 36, backgroundColor: colors.softBlue, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  deckLanguage: { flexShrink: 1, color: colors.muted, fontSize: fontSize.caption, fontWeight: '600' },
  deckName: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', marginTop: spacing.sm },
  deckActions: { position: 'absolute', end: spacing.sm, top: spacing.sm },
  selected: { backgroundColor: colors.softBlue },
  stats: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  dueBadge: { color: colors.caution, backgroundColor: colors.cautionSoft, paddingHorizontal: spacing.xs, paddingVertical: 4, borderRadius: spacing.xs, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: fontSize.caption, flexShrink: 1 },
  error: { color: colors.danger, fontSize: fontSize.body },
  pressed: { opacity: 0.6 },
  footer: { backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footerContent: { width: '100%', maxWidth: 640, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.xs },
  footerActions: { flexDirection: 'row', gap: spacing.xs },
  stackedFooterActions: { flexDirection: 'column' },
  footerButton: { flex: 1 },
});
