import { useTranslation } from '../i18n/use-translation';
import { useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Grade } from 'ts-fsrs';
import type { DueCard, ReviewCard, ReviewMode, ReviewRepository } from './review';
import VoiceAnswer from './VoiceAnswer';
import { matchesAnswer } from './evaluate-answer';
import { matchLiveAnswer } from './live-match';
import { imageUri } from '../media/media-store';
import { getVoiceEnabled } from '../settings/settings-repository';
import { defaultSpeechSettings, readSpeechSettings } from '../speech/speech-settings';
import { pickSpeechHints } from '../speech/context-hints';
import type { SpeechGrade } from '../speech/grader';
import SpokenResult, { type RecordingControls } from './SpokenResult';
import { LibraryIcon, LibraryMenu } from '../decks/library-controls';
import PhraseProgress from './PhraseProgress';
import { speechLanguage, speechParts } from '../speech/speech-language';
import { colors, spacing, radius, fontSize, studyCard } from '../theme';
import Button from '../components/Button';
import { initialReviewFlow, reviewFlowReducer, type RecallChoice } from './review-flow';
import SwipeCard from './SwipeCard';
import { useIsFocused, usePreventRemove } from 'expo-router/react-navigation';
import { Stack, useRouter } from 'expo-router';

import RatingChoices from './RatingChoices';
import SessionProgress from '../practice/session-progress';
import SessionSummary from '../practice/session-summary';
import { playSuccessHaptic } from '../utils/haptics';

type ReviewSession =
  | { mode: 'spaced'; cards: DueCard[] }
  | { mode: 'practice'; cards: ReviewCard[] };

type Props = { deckIds: readonly string[]; title: string; mode: ReviewMode; repository: ReviewRepository; onClose?: () => void };

export default function ReviewScreen({ deckIds, title, mode, repository, onClose }: Props) {
  const t = useTranslation();
  const router = useRouter();
  const focused = useIsFocused();
  const [speechSettings, setSpeechSettings] = useState(defaultSpeechSettings);
  const [spoken, setSpoken] = useState<{ grade: SpeechGrade; audio: ArrayBuffer } | null>(null);
  const [partial, setPartial] = useState('');
  const [confirmed, setConfirmed] = useState<readonly number[]>([]);
  const [voiceActive, setVoiceActive] = useState(false);
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [position, setPosition] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [flow, dispatch] = useReducer(reviewFlowReducer, initialReviewFlow);
  const [answer, setAnswer] = useState('');
  const [checkedTyped, setCheckedTyped] = useState(false);
  const [editing, setEditing] = useState(false);
  const recording = useRef<RecordingControls>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  usePreventRemove(saving, () => {});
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
          : { mode, cards: await repository.getDueCards(deckIds, new Date()) };
        if (active) setSession(next);
      } catch (err) {
        if (!active) return;
        console.error('Failed to load reviews:', err);
        setError(t("Couldn’t load cards."));
      }
    }
    void load();
    return () => { active = false; };
  }, [deckIds, loadAttempt, mode, repository]);
  useEffect(() => {
    if (!focused) { setPartial(''); setConfirmed([]); setVoiceActive(false); return; }
    let active = true;
    Promise.all([getVoiceEnabled(), readSpeechSettings()]).then(([enabled, settings]) => {
      if (active) { setVoiceEnabled(enabled); setSpeechSettings(settings); }
    }).catch((error) => console.warn('Could not load voice settings:', error));
    return () => { active = false; };
  }, [focused]);
  const card = session?.cards[position];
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
    setPartial('');
    setConfirmed([]);
    setCheckedTyped(false);
    setEditing(false);
    dispatch({ type: 'reset' });
  }
  function advance() {
    setPosition((current) => current + 1);
    setAnswer('');
    resetAnswer();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function nextPracticeCard() {
    if (session?.mode !== 'practice' || !card || !revealLocked.current) return;
    advance();
  }
  function reload() {
    if (busy.current) return;
    setSession(null);
    setPosition(0);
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

  const finished = session && position > 0 && !card && !error;
  const entry = <TextInput style={[styles.input, styles.entryInput]} placeholder={t("Enter your answer")}
    placeholderTextColor={colors.muted} value={answer} onChangeText={setAnswer} selectionColor={colors.primary} onSubmitEditing={() => { if (answer.trim()) showAnswer(true); }}
    returnKeyType="done" accessibilityLabel={t("Enter your answer")} />;

  const exact = spoken?.grade.verdict === 'exact' || (checkedTyped && exactTypedAnswer) || flow.recall === 'remembered';
  const miss = (spoken && spoken.grade.verdict !== 'exact') || (checkedTyped && !exactTypedAnswer) || flow.recall === 'not-remembered';

  return <>
    <Stack.Screen options={{
      title: isPractice ? t("All cards") : t("Spaced repetition"), gestureEnabled: !saving, headerBackVisible: !saving,
      headerRight: card && !flow.revealed ? () => <LibraryMenu label={t("Recall options")} icon="ellipsis" actions={[
        { label: t("Remembered"), run: () => selfAssess('remembered') },
        { label: t("Forgot"), run: () => selfAssess('not-remembered') },
      ]} /> : undefined,
    }} />
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.container}>
    {onClose && !finished && <Button title={t("Back to the deck")} variant="text" onPress={onClose} disabled={saving} style={styles.textButton} />}
    {(!card || deckIds.length > 1) && <Text style={styles.deckName}>{card?.deckName ?? title}</Text>}
    {!session && !error && <Text>{t("Loading…")}</Text>}
    {session && !card && !error && <>
      {finished
        ? <SessionSummary title={t(isPractice ? "All cards reviewed" : "Review complete")} completed={position} />
        : <View style={styles.card}>
          <Text style={styles.cue} accessibilityRole="header">{t(isPractice ? "No cards to study yet" : "No cards are due right now.")}</Text>
        </View>}
      {finishedPractice && <Button title={t("Start again")} onPress={reload} />}
      {!isPractice && <>
        {finished && onClose && <Button title={t("Back to the deck")} onPress={onClose} />}
        <Button title={t("Refresh")} variant="text" onPress={reload} />
      </>}
    </>}
    {session && card && <>
      <SessionProgress current={position + 1} total={session.cards.length} />
      <SwipeCard key={card.cardId} cue={card.translation} image={card.imageName ? imageUri(card.imageName) : undefined} revealed={flow.revealed} answer={card.text} language={card.targetLanguage} reading={card.reading} note={card.meaningNote} example={card.example}
        frontAccessory={parts.length > 1
          ? <PhraseProgress parts={parts} confirmed={confirmed} listening={voiceActive} />
          : null}
        tone={exact ? 'success' : miss ? 'miss' : undefined}
        onPronounce={() => recording.current?.stop()}
        onReveal={() => showAnswer()} onRecall={selfAssess} />
      {!flow.revealed ? <>
        <View style={styles.entry}>
          {focused && voiceEnabled ? <VoiceAnswer key={card.cardId} language={card.targetLanguage}
            transcript={voiceActive && parts.length <= 1 && partial ? t("Heard: {value}", { value: partial }) : undefined}
            phrase={parts.length > 1 || Array.from(card.text).length > 15}
            settings={speechSettings}
            targets={variants}
            parts={parts}
            hints={async () => pickSpeechHints(await repository.getSpeechVocabulary(deckIds, card.targetLanguage))}
            onSettings={() => router.push('/settings')}
            onPartial={setPartial}
            onProgress={setConfirmed}
            onActivity={setVoiceActive}
            onResult={(grade, audio) => {
              if (revealLocked.current) return;
              revealLocked.current = true;
              Keyboard.dismiss();
              setPartial('');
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
          {position === 0 && !voiceActive && <Text style={styles.swipeHint}>{t("Swipe left if you remembered, right if you forgot.")}</Text>}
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
            <LibraryIcon name="pencil" size={16} color={colors.muted} />
          </Pressable>)}
        {isPractice ? (
          <Button title={position === session.cards.length - 1 ? t("Finish") : t("Next")} onPress={nextPracticeCard} />
        ) : (
          session.mode === 'spaced' && <RatingChoices key={card.cardId} stateJson={session.cards[position].stateJson}
            saving={saving} onRate={submit} />
        )}
        <Button title={t("Answer again")} variant="text" onPress={() => { Keyboard.dismiss(); setAnswer(''); resetAnswer(); }} disabled={saving} style={styles.textButton} />
      </>}
    </>}
    {error && <>
      <Text style={styles.error} accessibilityRole="alert">{error}</Text>
      <Button title={session ? t("Refresh queue") : t("Try loading again")} variant="text" onPress={reload} />
    </>}
    </ScrollView>
  </>;
}

const styles = StyleSheet.create({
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
  swipeHint: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center' },
  comparisonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 44 },
  comparison: { color: colors.muted, fontSize: fontSize.caption, flexShrink: 1 },
  pressed: { opacity: 0.65 },
  error: { color: colors.danger, marginTop: 16 },
});
