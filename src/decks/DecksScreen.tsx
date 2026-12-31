import { readBudget } from '../review/review-repository';
import { combineCounts, planRound, type QueueCounts } from '../review/study-load';
import { useStudyLoad } from '../review/use-study-load';
import { QueueLabel } from '../review/RoundControls';
import { Sheet } from '../components/Sheet';
import PaperFan from '../components/PaperFan';
import EmptyCollection from '../components/EmptyCollection';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Button from '../components/Button';
import { folderRepository } from '../database/folder-repository';
import type { Folder } from '../folders/folder';
import type { Message } from '../i18n/messages';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { useStudyDrafts } from '../study/study-drafts';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck, DeckRepository } from './deck';
import { loadDeckCounts, type DeckCounts } from './deck-counts';
import { DeckTransferSheet } from './DeckTransferSheet';
import { prominentMenuSize, IconMenu } from '@/components/IconMenu';
import { AppIcon } from '@/components/AppIcon';
import { SelectionMark } from '@/components/SelectionMark';
import DeckCover, { DeckStamp } from './deck-cover';
import EmptyFolder from './empty-folder';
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

  const [loadError, setLoadError] = useState(false);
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
    setLoadError(false);

    async function load() {
      try {
        const [items, locations] = await Promise.all([repository.list(), folderRepository.list()]);
        if (!active) return;
        // Preserve the fan position when returning from a review with unchanged decks.
        setDecks(previous => previous.length === items.length && items.every((deck, i) =>
          deck.id === previous[i].id && deck.updatedAt === previous[i].updatedAt && deck.folderId === previous[i].folderId)
          ? previous : items);
        setFolders(locations);
        setLoading(false);
        setSelection((selected) => selected && new Set(items.filter((deck) => selected.has(deck.id)
          && (!folderId || deck.folderId === folderId)).map((deck) => deck.id)));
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

  const summary = useStudyLoad(useCallback(async (now: Date) => {
    const [counts, budget] = await Promise.all([loadDeckCounts(repository, decks, now), readBudget(now)]);
    const nextAt = Object.values(counts).reduce<string | null>((next, row) =>
      row.nextAt && (!next || row.nextAt < next) ? row.nextAt : next, null);
    return { counts, budget, nextAt };
  }, [repository, decks]), decks.length > 0);
  const counts: Record<string, DeckCounts> = summary.data?.counts ?? {};
  const budget = summary.data?.budget ?? null;
  const folder = folders.find((item) => item.id === (folderId ?? folderFilter));
  const visibleDecks = folderId || folder ? decks.filter((deck) => deck.folderId === (folder?.id ?? folderId)) : decks;
  const selectedIds = decks.filter(({ id }) => selection?.has(id)).map(({ id }) => id);
  const aggregate = (ids: readonly string[], field: 'words' | 'due') => {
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

  function folderActions(location: Folder, ids: string[]) {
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
    const showCover = totalDue === 0 && !reviewEntries.length && visibleDecks.length <= 3 && words != null;
    return <View style={showCover ? styles.coverRow : styles.deckCard}>
      <Pressable accessibilityRole={selection ? 'checkbox' : 'button'} accessibilityState={selection ? { checked } : undefined}
        accessibilityLabel={selection ? deck.name : t("Open {name}. Total words: {words}. Due: {due}", {
          name: deck.name, words: countLabel(words), due: countLabel(due),
        })}
        onPress={() => selection ? toggle([deck.id]) : openDeck(deck)}
        style={({ pressed }) => [showCover ? styles.coverLink : styles.deckLink, pressed && styles.pressed]}>
        {showCover ? <DeckCover title={deck.name} languageCode={deck.targetLanguage} deckId={deck.id} color={deck.color}
          wordCount={words} progress={counts[deck.id]?.progress} /> : <>
          <DeckStamp id={deck.id} color={deck.color} language={deck.targetLanguage} />
          <View style={styles.deckText}>
            <Text style={styles.deckName}>{deck.name}</Text>
            <Text style={styles.hint}>{languageName(deck.targetLanguage, locale)}
              {typeof words === 'number' && ` · ${t("Cards: {count}", { count: words.toLocaleString(locale) })}`}
            </Text>
          </View>
          <View style={styles.due}>
            {typeof due === 'number' && <AppIcon name="clock" size={14} color={due ? colors.primaryDark : colors.muted} />}
            <Text style={[styles.dueText, !due && styles.hint]}>{due?.toLocaleString(locale) ?? '—'}</Text>
          </View>
        </>}
        {selection && <View style={showCover ? styles.coverActions : styles.rowCheck} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <SelectionMark checked={checked} />
        </View>}
      </Pressable>
      {!selection && <View style={showCover ? styles.coverActions : styles.deckActions}>
        <IconMenu label={t("Actions for {name}", { name: deck.name })} icon="ellipsis" disabled={saving} actions={[
          { label: t("Spaced repetition"), run: () => startReview(deck),
            disabled: !rounds.get(deck.id)?.size },
          { label: t("Edit deck"), run: () => showForm({ kind: 'deck', deck }) },
          { label: t("Move to folder"), run: () => showTransfer({ type: 'move', ids: [deck.id] }), disabled: !folders.length },
          { label: t("Select"), run: () => toggle([deck.id]) },
          { label: t("Delete deck"), run: () => confirmDeleteDeck(deck), destructive: true },
        ]} />
      </View>}
    </View>;
  }

  const folderIds = folder ? visibleDecks.map(({ id }) => id) : [];
  const allInFolderSelected = folderIds.length > 0 && folderIds.every((id) => selection?.has(id));
  const hasSelectionItems = visibleDecks.length > 0;
  const unavailableFolder = folderId && !folder && !loading && !loadError;
  const selectControl = (hasSelectionItems || selection) && <Pressable accessibilityRole="button"
    accessibilityLabel={t(selection ? "Done" : "Select")}
    accessibilityState={{ selected: selection !== null }}
    onPress={() => setSelection(selection ? null : new Set())}
    style={({ pressed }) => [styles.select, selection && styles.selectionToggle, pressed && styles.pressed]}>
    <AppIcon name={selection ? 'checkmark.square.fill' : 'checkmark.square'} size={21} />
  </Pressable>;
  const rows: QueueCounts[] = [];
  const rounds = new Map<string, ReturnType<typeof planRound>>();
  const reviewEntries = visibleDecks.flatMap(deck => {
    const row = counts[deck.id];
    if (row?.due == null) return [];
    const queue = { ...combineCounts([]), ...row, due: row.due };
    rows.push(queue);
    const round = planRound(queue, budget);
    rounds.set(deck.id, round);
    return round.size ? [{ deck, size: round.size, fresh: round.fresh, progress: row.progress }] : [];
  });
  const totals = combineCounts(rows);
  const totalDue = aggregate(visibleDecks.map(({ id }) => id), 'due');

  const folderPickerButton = !folderId && folders.length > 0 && (
    <Pressable accessibilityRole="button" accessibilityLabel={t("Folders")}
      onPress={() => setFolderPicker(true)} style={({ pressed }) => [styles.select, pressed && styles.pressed]}>
      <AppIcon name="folder" size={20} />
    </Pressable>
  );

  const listControls = <View style={styles.toolbar}>{selectControl}{folderPickerButton}</View>;

  const addControl = !selection && !unavailableFolder && <IconMenu
    label={t("Add")} icon="plus" prominent disabled={saving || loading}
    actions={[
      { label: t("New deck"), run: () => showForm({ kind: 'deck' }) },
      ...(folder ? [{ label: t("Add existing decks"), run: () => showTransfer({ type: 'add', folder }) }] : []),
      ...(!folderId ? [{ label: t("New folder"), run: () => showForm({ kind: 'folder' }) }] : []),
    ]} />;
  const showFloatingAdd = !loading && !loadError && Boolean(addControl);
  const addButtonBottom = insets.bottom + spacing.md;
  const listBottomPadding = showFloatingAdd
    ? addButtonBottom + prominentMenuSize + spacing.xs
    : spacing.sm + (selection ? 0 : insets.bottom);

  return <>
    {folderId && <Stack.Screen options={{
      title: folder?.name ?? t("Folder"),
      headerRight: folder && !selection ? () => <IconMenu label={t("Folder actions")} icon="ellipsis" disabled={saving}
        actions={[
          { label: t("Rename folder"), run: () => showForm({ kind: 'folder', folder }) },
          { label: t("Delete folder"), run: () => confirmDeleteFolder(folder), destructive: true },
        ]} /> : undefined,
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
              <Text style={styles.hint}><QueueLabel counts={totals} budget={budget} /></Text>}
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
                    disabled={!folderIds.length || aggregate(folderIds, 'words') === 0} onPress={() => openStudy(folderIds, folder.id)} />
                  {!folderId && <IconMenu label={t("Folder actions")} icon="ellipsis" disabled={saving}
                    actions={folderActions(folder, folderIds)} />}
                </>}
              {listControls}
            </View>
            {!loading && !loadError && !selection && visibleDecks.length === 0 && <EmptyFolder />}
          </>}
          {!folder && !folderId && !loading && !loadError && !selection && !decks.length &&
            <EmptyCollection title={t("No decks yet")} hint={t("Tap + to create your first deck.")} illustration={
              <PaperFan><View style={styles.cardLines}>
                <View style={styles.cardLine} />
                <View style={[styles.cardLine, styles.shortCardLine]} />
              </View></PaperFan>
            } />}
        </View>
      }
      ListFooterComponent={(summary.data === null || summary.data?.budget === null || visibleDecks.some(deck => counts[deck.id] && counts[deck.id].fresh == null))
        ? <Button title={t("Refresh counts")} variant="text" onPress={summary.retry} /> : undefined}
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
          <AppIcon name="folder" size={18} />
          <Text style={styles.folderText}>{item.name}</Text>
          {(folder?.id ?? null) === item.id && <AppIcon name="checkmark" size={16} />}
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
  title: { flexShrink: 1, color: colors.primary, fontSize: fontSize.title, fontWeight: '800', letterSpacing: -1 },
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
  cardLines: { gap: 6 },
  cardLine: { width: 26, height: 3, borderRadius: 2, backgroundColor: colors.border },
  shortCardLine: { width: 17 },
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
