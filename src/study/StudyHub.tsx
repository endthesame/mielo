import DeckCover from '../decks/deck-cover';
import ModeRow from './mode-row';
import { Stack, useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { loadClozeContent } from '../cloze/cloze-content';
import { prepareStudyCloze } from '../cloze/cloze-study';
import Button from '../components/Button';
import { deckRepository } from '../database/deck-repository';
import { folderRepository } from '../database/folder-repository';
import type { Deck } from '../decks/deck';
import { LibraryIcon } from '../decks/library-controls';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { quizModes } from '../quiz/quiz-preferences';
import { QuizLaunchControls } from '../quiz/quiz-launch-row';
import { canStartQuiz, prepareQuiz, type QuizMode } from '../quiz/quiz';
import { countDueCards, reviewRepository } from '../review/review-repository';
import type { ReviewCard } from '../review/review';
import { colors, fontSize, radius, spacing } from '../theme';
import { useStudyDrafts } from './study-drafts';
import type { StudyDraft, StudyMode } from './study-scope';

type Preview = {
  decks: Deck[];
  folderName?: string;
  content: Awaited<ReturnType<typeof loadClozeContent>>;
  cards: ReviewCard[];
};

export default function StudyHub({ id, draft }: { id: string; draft: StudyDraft }) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { width, fontScale } = useWindowDimensions();
  const router = useRouter();
  const drafts = useStudyDrafts();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [selectedIds, setSelectedIds] = useState<readonly string[]>(draft.scope.deckIds);
  const [quizMode, setQuizMode] = useState(draft.quizMode);
  const [updating, setUpdating] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [showDecks, setShowDecks] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const [due, setDue] = useState<number | null>(null);
  const [dueError, setDueError] = useState(false);
  const routePending = useRef(false);

  useEffect(() => () => { drafts.remove(id); }, [drafts, id]);

  useFocusEffect(useCallback(() => {
    let active = true;
    routePending.current = false;
    setUpdating(true);
    setError(false);
    setQuizMode(draft.quizMode);

    async function load() {
      try {
        const { scope } = draft;
        const [decks, folder] = await Promise.all([
          deckRepository.listByIds(scope.deckIds),
          scope.type === 'folder' ? folderRepository.getById(scope.folderId) : null,
        ]);
        if (!active) return;
        const ids = decks.map((deck) => deck.id);
        const [content, cards] = await Promise.all([loadClozeContent(ids), reviewRepository.getPracticeCards(ids)]);
        if (active) setPreview({ decks, folderName: folder?.name, content, cards });
      } catch (reason) {
        if (!active) return;
        console.error('Failed to prepare study options:', reason);
        setError(true);
      } finally {
        if (active) setUpdating(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [draft, attempt]));

  const selection = useMemo(() => {
    const selected = new Set(selectedIds);
    const decks = preview?.decks.filter((deck) => selected.has(deck.id)) ?? [];
    const ids = decks.map((deck) => deck.id);
    const words = preview?.content.words.filter((word) => selected.has(word.deckId)) ?? [];
    const cards = preview?.cards.filter((card) => selected.has(card.deckId)) ?? [];
    const clozeCount = preview ? prepareStudyCloze(decks, { words, examples: preview.content.examples }, Infinity).length : 0;
    const pool = prepareQuiz(cards);
    const availableModes = new Set(quizModes.filter(({ key }) => canStartQuiz(pool, key)).map(({ key }) => key));
    return { decks, ids, words, deckNames: new Map(decks.map(({ id, name }) => [id, name])), practiceCount: cards.length, clozeCount, availableModes };
  }, [preview, selectedIds]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setDue(null);
    setDueError(false);
    if (!updating) countDueCards(selection.ids, new Date()).then((count) => {
      if (active) setDue(count);
    }).catch((reason) => {
      if (!active) return;
      console.error('Failed to count due cards for study:', reason);
      setDueError(true);
    });
    return () => { active = false; };
  }, [selection.ids, updating, attempt]));

  const title = preview?.folderName ?? t("Study together");
  const effectiveMode = selection.availableModes.has(quizMode) ? quizMode : 'mixed';
  const dueLabel = due?.toLocaleString(locale);
  const chipWidth = { maxWidth: Math.min(width - 2 * spacing.screen, 480) };
  const collapseDecks = selection.decks.length > 3;
  function launch(mode: StudyMode) {
    if (routePending.current || updating || error || !selection.decks.length) return;
    routePending.current = true;
    draft.scope = { ...draft.scope, deckIds: selection.ids };
    if (mode === 'quiz') draft.quizMode = effectiveMode;
    router.push({ pathname: '/study/[id]/session', params: { id, mode } });
  }

  return <>
    <Stack.Screen options={{ title }} />
    <FlatList data={showWords ? selection.words : []} keyExtractor={(item) => item.id}
      contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}
      renderItem={({ item }) => <View style={styles.wordRow}>
        <View style={styles.wordText}>
          <Text style={styles.word}>{item.text}</Text>
          <Text style={styles.hint}>{item.translation}</Text>
        </View>
        <Text style={styles.wordDeck}>{selection.deckNames.get(item.deckId)}</Text>
      </View>}
      ListHeaderComponent={<View style={styles.header}>
      {updating && !preview && <Text style={styles.hint}>{t("Preparing study…")}</Text>}
      {error && <View style={styles.group}>
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load the study options.")}</Text>
        <Button title={t("Try again")} variant="secondary" onPress={() => setAttempt((value) => value + 1)} />
      </View>}
      {preview && !selection.decks.length && <View style={styles.group}>
        <Text style={styles.heading}>{t("No decks available")}</Text>
        <Button title={t("My decks")} variant="secondary" onPress={() => router.dismissTo('/decks')} />
      </View>}
      {selection.decks.length > 0 && <>
        <View style={styles.group}>
          <DeckCover title={title} wordCount={selection.words.length} />
          <Text style={styles.heading} accessibilityRole="header">{t("Selected decks: {count}", { count: selection.decks.length })}</Text>
          {collapseDecks && <Button title={t(showDecks ? "Hide selected decks" : "Show selected decks")}
            variant="text" expanded={showDecks} onPress={() => setShowDecks((open) => !open)} />}
          {(!collapseDecks || showDecks) && <View style={[styles.chips, fontScale >= 1.5 && styles.stackedChips]}>
            {selection.decks.map((deck) => {
              if (selection.decks.length === 1) return <View key={deck.id} style={[styles.chip, chipWidth]}>
                <Text style={styles.chipText}>{deck.name}</Text>
              </View>;
              return <Pressable key={deck.id} accessibilityRole="button" accessibilityLabel={t("Remove {name} from study", { name: deck.name })}
                onPress={() => setSelectedIds((ids) => ids.filter((id) => id !== deck.id))}
                style={({ pressed }) => [styles.chip, chipWidth, pressed && styles.pressed]}>
                <Text style={styles.chipText}>{deck.name}</Text>
                <LibraryIcon name="xmark" size={12} />
              </Pressable>;
            })}
          </View>}
          <Text accessibilityLiveRegion="polite" style={styles.hint}>
            {t("Total words: {value}", { value: selection.words.length.toLocaleString(locale) })}
            {' · '}{t("Due: {value}", { value: dueLabel ?? t(dueError ? "unavailable" : "loading…") })}
          </Text>
        </View>
        <View style={styles.group}>
          <Button title={t("Spaced repetition")} align="start" disabled={updating || error || !due}
            badge={dueLabel === undefined ? undefined : {
              text: dueLabel, accessibilityLabel: t("Spaced repetition. Due: {value}", { value: dueLabel }),
            }} onPress={() => launch('spaced')} />
          {due === 0 && <Text style={styles.hint}>{t("No cards are due right now.")}</Text>}
          {dueError && <Button title={t("Refresh counts")} variant="text" align="start" onPress={() => setAttempt((value) => value + 1)} />}
          <ModeRow title={t("All cards")} icon="rectangle.stack" disabled={updating || error || !selection.practiceCount} onPress={() => launch('practice')} />
          <QuizLaunchControls mode={effectiveMode} disabled={updating || error || !selection.availableModes.has('mixed')}
            allowsMode={(mode) => selection.availableModes.has(mode)} onChange={(mode: QuizMode) => { setQuizMode(mode); draft.quizMode = mode; }}
            onStart={() => launch('quiz')} />
          {!selection.availableModes.has('mixed') && <Text style={styles.hint}>{t("You need at least two cards with different answers.")}</Text>}
          <ModeRow title={t("Fill in the blank")} icon="text.alignleft" disabled={updating || error || !selection.clozeCount} onPress={() => launch('cloze')} />
          <Text style={styles.hint}>{selection.clozeCount ? t("Available exercises: {count}", { count: selection.clozeCount }) : t("No examples ready for this mode.")}</Text>
        </View>
        {selection.words.length > 0 && <Pressable accessibilityRole="button" accessibilityState={{ expanded: showWords }}
          style={({ pressed }) => [styles.wordToggle, pressed && styles.pressed]} onPress={() => setShowWords((value) => !value)}>
          <Text style={styles.heading}>{t("Words in this session")}</Text>
          <LibraryIcon name={showWords ? 'chevron.up' : 'chevron.down'} size={14} />
        </Pressable>}
      </>}
      </View>} />
  </>;
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen },
  header: { gap: spacing.screen },
  group: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  stackedChips: { flexDirection: 'column' },
  chip: { minHeight: 44, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, backgroundColor: colors.primarySoft,
    borderRadius: radius.input, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  heading: { flexShrink: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  chipText: { flexShrink: 1, color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.body },
  wordToggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs, minHeight: 44 },
  wordRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', paddingVertical: spacing.sm, gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  wordText: { flexGrow: 1, flexBasis: 140, gap: 4 },
  word: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  wordDeck: { maxWidth: '100%', color: colors.primaryDark, fontSize: fontSize.caption, backgroundColor: colors.primarySoft,
    borderRadius: radius.input, paddingHorizontal: spacing.xs, paddingVertical: 4 },
  pressed: { opacity: 0.6 },
});
