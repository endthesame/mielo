import { editSession, needsNewAttempt, type ReviewSession } from './card-edit';
import EditCardSheet from '../vocabulary/EditCardSheet';
import type { UpdateVocabularyItem, VocabularyItem, VocabularyRepository } from '../vocabulary/vocabulary';
import { pronunciationEngine } from '../pronunciation';
import RoundControls from './RoundControls';
import { useQueue } from './use-study-load';
import type { ReviewStart } from './study-load';
import { useTranslation } from '../i18n/use-translation';
import { useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from 'react';
import { AppState, AccessibilityInfo, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Grade } from 'ts-fsrs';
import type { ReviewMode, ReviewRepository } from './review';
import { availableEngines, speechEngines } from '../speech';
import VoiceAnswer from './VoiceAnswer';
import { matchesAnswer } from './evaluate-answer';
import { matchLiveAnswer } from './live-match';
import { imageUri } from '../media/media-store';
import { getVoiceEnabled, hasSeenRoundHint, markRoundHintSeen } from '../settings/settings-repository';
import { defaultSpeechSettings, readSpeechSettings } from '../speech/speech-settings';
import { pickSpeechHints } from '../speech/context-hints';
import type { SpeechGrade } from '../speech/grader';
import SpokenResult, { type RecordingControls } from './SpokenResult';
import { AppIcon } from '@/components/AppIcon';
import { IconMenu } from '@/components/IconMenu';
import PhraseProgress from './PhraseProgress';
import { speechLanguage, speechParts } from '../speech/speech-language';
import { colors, spacing, radius, fontSize, studyCard } from '../theme';
import Button from '../components/Button';
import { initialReviewFlow, reviewFlowReducer, type RecallChoice } from './review-flow';
import { useReviewExamples } from './use-review-examples';
import Animated from 'react-native-reanimated';
import { cardLayout } from '../practice/card-motion';
import SwipeCard from './SwipeCard';
import { useIsFocused, usePreventRemove } from 'expo-router/react-navigation';
import { Stack, useRouter } from 'expo-router';

import RatingChoices from './RatingChoices';
import SessionProgress from '../practice/session-progress';
import SessionSummary from '../practice/session-summary';
import { playSuccessHaptic } from '../utils/haptics';

type Props = { initialStart: ReviewStart; deckIds: readonly string[]; title: string; mode: ReviewMode; repository: ReviewRepository; vocabulary: VocabularyRepository; onClose?: () => void };

export default function ReviewScreen({ initialStart, deckIds: initialDeckIds, title, mode, repository, vocabulary, onClose }: Props) {
  // A focus refresh can replace the deck objects while a round is in progress.
  const [deckIds] = useState(initialDeckIds);
  const [showHint, setShowHint] = useState(false);
  const t = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const [speechSettings, setSpeechSettings] = useState(defaultSpeechSettings);
  const [spoken, setSpoken] = useState<{ grade: SpeechGrade; audio: ArrayBuffer } | null>(null);
  const [confirmed, setConfirmed] = useState<readonly number[]>([]);
  const [voiceActive, setVoiceActive] = useState(false);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [position, setPosition] = useState(0);
  const [start, setStart] = useState(initialStart);
  const [loadingRound, setLoadingRound] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [flow, dispatch] = useReducer(reviewFlowReducer, initialReviewFlow);
  const [answer, setAnswer] = useState('');
  const [checkedTyped, setCheckedTyped] = useState(false);
  const [editing, setEditing] = useState(false);
  const recording = useRef<RecordingControls>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editingCard, setEditingCard] = useState(false);
  const [exampleRevision, setExampleRevision] = useState(0);
  usePreventRemove(saving || editingCard, () => {});
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const busy = useRef(false);
  const revealLocked = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const next: ReviewSession = mode === 'practice'
          ? { mode, cards: await repository.getPracticeCards(deckIds) }
          : { mode, ...await repository.getRound(deckIds, new Date(), start) };
        if (active) {
          setPosition(0);
          setSession(next);
          setLoadingRound(false);
        }
      } catch (err) {
        if (!active) return;
        setLoadingRound(false);
        console.error('Failed to load reviews:', err);
        setError(t("Couldn’t load cards."));
      }
    }
    void load();
    return () => { active = false; };
  }, [deckIds, loadAttempt, mode, repository, start]);
  useEffect(() => {
    if (!focused) { setConfirmed([]); setVoiceActive(false); return; }
    let active = true;
    Promise.all([getVoiceEnabled(), readSpeechSettings()]).then(([enabled, settings]) => {
      if (active) { setVoiceEnabled(enabled); setSpeechSettings(settings); }
    }).catch((error) => console.warn('Could not load voice settings:', error));
    return () => { active = false; };
  }, [focused]);
  const firstLimitedCard = session?.mode === 'spaced' && session.limited && session.cards.length > 0 && position === 0;
  useEffect(() => {
    if (!firstLimitedCard) return;
    let active = true;
    hasSeenRoundHint().then(async seen => {
      if (!seen && active) {
        setShowHint(true);
        await markRoundHintSeen();
      }
    }).catch(error => console.warn('Could not update study hint', error));
    return () => { active = false; };
  }, [firstLimitedCard]);
  const card = session?.cards[position];
  const examples = useReviewExamples(card?.exampleWordId, repository.getExamples, exampleRevision);
  const roundActive = focused && !!card;
  useEffect(() => {
    const release = speechEngines[speechSettings.engine].releaseIdleModel;
    if (!roundActive || !release) return;
    const clear = () => { void release().catch(console.warn); };
    const warning = AppState.addEventListener('memoryWarning', clear);
    const background = AppState.addEventListener('change', state => { if (state === 'background') clear(); });
    return () => { warning.remove(); background.remove(); clear(); };
  }, [roundActive, speechSettings.engine]);
  const parts = useMemo(() => card ? speechParts(card.text, speechLanguage(card.targetLanguage)) : [],
    [card?.text, card?.targetLanguage]);
  const isPractice = mode === 'practice';
  const finishedPractice = isPractice && position > 0;
  function selfAssess(choice: RecallChoice) {
    if (revealLocked.current) return;
    revealLocked.current = true;
    Keyboard.dismiss();
    dispatch({ type: 'self-assessment', choice });
    announceReveal();
  }
  function showAnswer(check = false) {
    if (revealLocked.current) return;
    revealLocked.current = true;
    Keyboard.dismiss();
    const hasAnswer = check && Boolean(answer.trim());
    setCheckedTyped(hasAnswer);
    if (hasAnswer && exactTypedAnswer) {
      void playSuccessHaptic();
    }
    dispatch({ type: 'show-answer' });
    announceReveal(hasAnswer ? feedback : null);
  }
  function announceReveal(status?: string | null) {
    if (Platform.OS !== 'ios' || !card) return;
    const revealedAnswer = t("Answer: {answer}", { answer: card.text });
    AccessibilityInfo.announceForAccessibility(status ? `${status} ${revealedAnswer}` : revealedAnswer);
  }
  function resetAnswer() {
    revealLocked.current = false;
    setSpoken(null);
    setVoiceActive(false);
    setConfirmed([]);
    setCheckedTyped(false);
    setEditing(false);
    dispatch({ type: 'reset' });
  }
  function openEditor() {
    if (!card || !flow.revealed || busy.current) return;
    busy.current = true;
    Keyboard.dismiss();
    recording.current?.stop();
    void pronunciationEngine.stop().catch(reason => console.warn('Could not stop pronunciation:', reason));
    setEditing(false);
    setEditingCard(true);
  }

  function saveEdit(word: VocabularyItem, changes: UpdateVocabularyItem) {
    if (!session || !card || word.id !== card.vocabularyId) return;
    const updated = editSession(session, word, changes);
    setSession(updated);
    if (changes.examples?.length || changes.removedExampleIds?.length) {
      setExampleRevision(value => value + 1);
    }
    if (needsNewAttempt(card, updated.cards[position])) {
      setAnswer('');
      resetAnswer();
      scroll.current?.scrollTo({ y: 0, animated: false });
    }
  }

  function advance() {
    setPosition((current) => current + 1);
    setAnswer('');
    resetAnswer();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function nextPracticeCard() {
    if (busy.current || session?.mode !== 'practice' || !card || !revealLocked.current) return;
    advance();
  }
  function loadRound(next: ReviewStart) {
    if (busy.current || loadingRound) return;
    if (card || isPractice) setSession(null);
    setShowHint(false);
    setLoadingRound(true);
    setStart(next);
    setAnswer('');
    resetAnswer();
    setError(null);
    scroll.current?.scrollTo({ y: 0, animated: false });
    setLoadAttempt((current) => current + 1);
  }
  async function submit(rating: Grade) {
    const dueCard = session?.mode === 'spaced' ? session.cards[position] : undefined;
    if (!dueCard || !revealLocked.current || busy.current) return;
    busy.current = true; setSaving(true); setError(null);
    try {
      await repository.submitReview(dueCard, rating, new Date());
      advance();
    } catch (err) { console.error('Failed to submit review:', err); setError(t("Couldn’t save your rating. Refresh the queue and try again.")); }
    finally { busy.current = false; setSaving(false); }
  }
  const alternatives = card ? JSON.parse(card.acceptedAnswers) as string[] : [];
  const variants = card ? [card.text, card.reading, ...alternatives] : [];
  const exactTypedAnswer = Boolean(card && answer.trim() && matchesAnswer(answer, card.text, card.reading, alternatives));
  const feedback = card && answer.trim() ? (
    exactTypedAnswer ? t("Your answer matches.")
      : matchLiveAnswer(answer, variants) === 'fuzzy' ? t("Close match. Compare your answer with the card.")
      : t("Your answer differs. Compare it with the card.")
  ) : null;

  const finished = session && position > 0 && !card;
  const queue = useQueue(deckIds, session?.mode === 'spaced' && !card);
  const reload = () => loadRound(start);
  const entry = <TextInput style={[styles.input, styles.entryInput]} placeholder={t("Enter your answer")}
    placeholderTextColor={colors.muted} value={answer} onChangeText={setAnswer} selectionColor={colors.primary} onSubmitEditing={() => { if (answer.trim()) showAnswer(true); }}
    returnKeyType="done" accessibilityLabel={t("Enter your answer")} />;

  const exact = spoken?.grade.verdict === 'exact' || (checkedTyped && exactTypedAnswer) || flow.recall === 'remembered';
  const miss = (spoken && spoken.grade.verdict !== 'exact') || (checkedTyped && !exactTypedAnswer) || flow.recall === 'not-remembered';

  return <>
    <Stack.Screen options={{
      title: isPractice ? t("All cards") : t("Spaced repetition"), gestureEnabled: !saving, headerBackVisible: !saving,
      headerRight: card ? () => flow.revealed
        ? <Pressable accessibilityRole="button" accessibilityLabel={t('Edit card')} disabled={saving || editingCard}
            onPress={openEditor} style={({ pressed }) => [styles.editCard, (pressed || saving) && styles.pressed]}>
            <AppIcon name="square.and.pencil" />
          </Pressable>
        : <IconMenu label={t("Recall options")} icon="ellipsis" actions={[
            { label: t("Remembered"), run: () => selfAssess('remembered') },
            { label: t("Forgot"), run: () => selfAssess('not-remembered') },
          ]} /> : undefined,
    }} />
    {editingCard && card && <EditCardSheet repository={vocabulary}
      deck={{ id: card.deckId, targetLanguage: card.targetLanguage, translationLanguage: card.translationLanguage }}
      original={{ id: card.vocabularyId, text: card.text, translation: card.translation,
        reading: card.reading, meaningNote: card.meaningNote, acceptedAnswers: alternatives }}
      onSaved={saveEdit} onClose={() => {
        busy.current = false;
        setEditingCard(false);
      }} />}
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.container}>
    {onClose && !finished && (card || isPractice) && <Button title={t("Back to the deck")} variant="text" onPress={onClose} disabled={saving} style={styles.textButton} />}
    {(!card || deckIds.length > 1) && <Text style={styles.deckName}>{card?.deckName ?? title}</Text>}
    {!session && !error && <Text>{t("Loading…")}</Text>}
    {session && !card && <>
      {finished
        ? <SessionSummary title={t(isPractice ? "All cards reviewed" : "Round complete")} completed={position} />
        : isPractice && <View style={styles.card}>
          <Text style={styles.cue} accessibilityRole="header">{t("No cards to study yet")}</Text>
        </View>}
      {finishedPractice && <Button title={t("Start again")} onPress={reload} />}
      {!isPractice && <RoundControls queue={queue.data} onRetry={queue.retry} disabled={loadingRound}
        onDone={onClose ?? (() => router.back())} reviewsOnly={start === 'reviews'} onStart={loadRound} />}
    </>}
    {session && card && <>
      <SessionProgress current={position + 1} total={session.cards.length} />
      <SwipeCard key={card.cardId} advancing={position > 0} cue={card.translation} image={card.imageName ? imageUri(card.imageName) : undefined} revealed={flow.revealed} answer={card.text} language={card.targetLanguage} reading={card.reading} note={card.meaningNote} examples={examples}
        frontAccessory={parts.length > 1
          ? <PhraseProgress parts={parts} confirmed={confirmed} listening={voiceActive} />
          : null}
        tone={exact ? 'success' : miss ? 'miss' : undefined}
        onPronounce={() => recording.current?.stop()}
        onReveal={() => showAnswer()} onRecall={selfAssess} />
      <Animated.View key={card.cardId + '-actions'} layout={cardLayout}>
        {!flow.revealed ? <>
          <View style={styles.entry}>
            {focused && voiceEnabled && availableEngines.length > 0 ? <VoiceAnswer key={card.cardId} language={card.targetLanguage}
              phrase={parts.length > 1 || Array.from(card.text).length > 15}
              settings={speechSettings}
              targets={variants}
              parts={parts}
              hints={async () => pickSpeechHints(await repository.getSpeechVocabulary(deckIds, card.targetLanguage))}
              onSettings={() => router.push('/settings/voice')}
              onProgress={setConfirmed}
              onActivity={setVoiceActive}
              onResult={(grade, audio) => {
                if (revealLocked.current) return;
                revealLocked.current = true;
                Keyboard.dismiss();
                setSpoken({ grade, audio });
                dispatch({ type: 'show-answer' });
                scroll.current?.scrollTo({ y: 0, animated: false });
                if (grade.verdict === 'exact') void playSuccessHaptic();
                if (Platform.OS === 'ios') {
                  AccessibilityInfo.announceForAccessibility(t(grade.verdict === 'exact' ? "Answer matches"
                    : grade.verdict === 'close' ? "Close match" : "The answers differ"));
                }
              }}>{entry}</VoiceAnswer> : entry}
            {!voiceActive && <View style={styles.entryActions}>
              <Button title={t("Check")} variant="text" disabled={!answer.trim()} onPress={() => showAnswer(true)} />
              <Button title={t("Show answer")} variant="text" onPress={() => showAnswer()} />
            </View>}
            {position === 0 && !voiceActive && (showHint
              ? <Pressable accessibilityRole="button" onPress={() => router.push('/settings/study')} style={styles.limitHint}>
                <Text style={styles.swipeHint}>{t('Short rounds keep the rest of your cards in the deck.')}</Text>
                <Text style={styles.limitLink}>{t('New cards per day')}</Text>
              </Pressable>
              : <Text style={styles.swipeHint}>{t("Swipe left if you remembered, right if you forgot.")}</Text>)}
          </View>
        </> : <>
          {!spoken && flow.recall && <Text style={styles.hint}>{flow.recall === 'remembered' ? t("You marked this word as remembered.") : t("You marked this word as forgotten.")}</Text>}
          {spoken && <SpokenResult ref={recording} {...spoken} visible={focused} expected={card.text} />}
          {checkedTyped && (!exactTypedAnswer || editing) && (editing
            ? <TextInput accessibilityLabel={t("Your answer")} style={styles.input}
              value={answer} onChangeText={setAnswer} editable={!saving} autoFocus returnKeyType="done"
              onSubmitEditing={() => setEditing(false)} />
            : <Pressable accessibilityRole="button" accessibilityHint={t("Edit answer")} disabled={saving}
              onPress={() => setEditing(true)} style={({ pressed }) => [styles.comparisonRow, pressed && styles.pressed]}>
              <Text style={styles.comparison} accessibilityLiveRegion="polite">
                {t("Compared answer: {heard} → {expected}", { heard: answer.trim(), expected: card.text })}
              </Text>
              <AppIcon name="square.and.pencil" size={16} color={colors.muted} />
            </Pressable>)}
          {isPractice ? (
            <Button title={position === session.cards.length - 1 ? t("Finish") : t("Next")} onPress={nextPracticeCard} />
          ) : (
            session.mode === 'spaced' && <RatingChoices key={card.cardId} stateJson={session.cards[position].stateJson}
              saving={saving} onRate={submit} />
          )}
          <Button title={t("Answer again")} variant="text" onPress={() => { Keyboard.dismiss(); setAnswer(''); resetAnswer(); }} disabled={saving} style={styles.textButton} />
        </>}
      </Animated.View>
    </>}
    {error && <>
      <Text style={styles.error} accessibilityRole="alert">{error}</Text>
      <Button title={session ? t("Refresh queue") : t("Try loading again")} variant="text" onPress={reload} />
    </>}
    </ScrollView>
  </>;
}

const styles = StyleSheet.create({
  editCard: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen },
  deckName: { color: colors.muted, fontSize: fontSize.body, fontWeight: '600' },
  textButton: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  hint: { color: colors.muted, marginVertical: 12, lineHeight: 21 },
  card: { ...studyCard, padding: spacing.screen, minHeight: 190, justifyContent: 'center', marginVertical: spacing.sm },
  cue: { color: colors.text, fontSize: 30, fontWeight: '700' },
  input: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.input, paddingHorizontal: spacing.sm, minHeight: 48, color: colors.text, fontSize: fontSize.body },
  entry: { gap: spacing.sm, marginTop: spacing.sm },
  entryInput: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  entryActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.xxs },
  limitHint: { alignItems: 'center', justifyContent: 'center', minHeight: 44, gap: spacing.xxs },
  limitLink: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '600' },
  swipeHint: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center' },
  comparisonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 44 },
  comparison: { color: colors.muted, fontSize: fontSize.caption, flexShrink: 1 },
  pressed: { opacity: 0.65 },
  error: { color: colors.danger, marginTop: 16 },
});
