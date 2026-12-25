import { useTranslation } from '../i18n/use-translation';
import { useEffect, useMemo, useReducer, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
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
import SpokenResult from './SpokenResult';
import PhraseProgress from './PhraseProgress';
import { speechLanguage, speechParts } from '../speech/speech-language';
import { colors, spacing, radius, fontSize } from '../theme';
import Button from '../components/Button';
import { initialReviewFlow, reviewFlowReducer, type RecallChoice } from './review-flow';
import SwipeCard from './SwipeCard';
import { useIsFocused, usePreventRemove } from 'expo-router/react-navigation';
import { Stack, useRouter } from 'expo-router';

import RatingChoices from './RatingChoices';
import SessionProgress from '../practice/session-progress';
import SessionSummary from '../practice/session-summary';
import SuccessMark from '../practice/success-mark';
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
  const [showAnswerEditor, setShowAnswerEditor] = useState(false);
  const [typedSuccess, setTypedSuccess] = useState(false);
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
  function showAnswer() {
    if (revealLocked.current) return;
    revealLocked.current = true;
    Keyboard.dismiss();
    const hasAnswer = Boolean(answer.trim());
    setShowAnswerEditor(hasAnswer);
    if (hasAnswer && exactTypedAnswer) {
      setTypedSuccess(true);
      void playSuccessHaptic();
    }
    dispatch({ type: 'show-answer' });
    announceReveal(feedback);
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
    setShowAnswerEditor(false);
    setTypedSuccess(false);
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
    placeholderTextColor={colors.muted} value={answer} onChangeText={setAnswer} onSubmitEditing={showAnswer}
    returnKeyType="done" accessibilityLabel={t("Enter your answer")} />;

  return <>
    <Stack.Screen options={{ title: isPractice ? t("All cards") : t("Spaced repetition"), gestureEnabled: !saving, headerBackVisible: !saving }} />
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.container}>
    {onClose && !finished && <Button title={t("Back to the deck")} variant="text" onPress={onClose} disabled={saving} style={styles.textButton} />}
    <Text style={styles.deckName}>{card?.deckName ?? title}</Text>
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
      {!isPractice && <SessionProgress completed={position} total={session.cards.length} />}
      <SwipeCard key={card.cardId} showGestureHint={position === 0} cue={card.translation} image={card.imageName ? imageUri(card.imageName) : undefined} revealed={flow.revealed} answer={card.text} language={card.targetLanguage} reading={card.reading} note={card.meaningNote} example={card.example}
        frontAccessory={parts.length > 1
          ? <PhraseProgress parts={parts} confirmed={confirmed} listening={voiceActive} />
          : null}
        spokenAnswer={spoken && <SpokenResult {...spoken} visible={focused} expected={card.text} language={card.targetLanguage} />}
        onReveal={showAnswer} onRecall={selfAssess} />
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
          <Button title={t(answer.trim() ? "Check answer" : "Show answer")} onPress={showAnswer} />
        </View>
      </> : <>
        {!spoken && flow.recall && <Text style={styles.hint}>{flow.recall === 'remembered' ? t("You marked this word as remembered.") : t("You marked this word as forgotten.")}</Text>}
        {showAnswerEditor && <><Text style={styles.hint}>{t("Your answer · tap to edit")}</Text>
          <TextInput accessibilityLabel={t("Your answer")} style={styles.input} value={answer} onChangeText={(value) => { setAnswer(value); dispatch({ type: 'edit-answer' }); }} />
          {feedback && <View style={[styles.feedback, exactTypedAnswer && styles.correctFeedback]}>
            {exactTypedAnswer && <SuccessMark animate={typedSuccess} />}
            <Text style={[styles.feedbackText, exactTypedAnswer && styles.correctText]} accessibilityLiveRegion="polite">{feedback}</Text>
          </View>}</>}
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
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 24, minHeight: 190, justifyContent: 'center', marginVertical: 12, borderBottomWidth: 4, borderBottomColor: colors.border },
  cue: { color: colors.text, fontSize: 30, fontWeight: '700' },
  input: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.input, padding: 14, marginBottom: spacing.md, fontSize: fontSize.body },
  entry: { gap: spacing.sm, marginTop: spacing.sm },
  entryInput: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  feedback: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, gap: spacing.xs, marginTop: spacing.xs, borderRadius: radius.input },
  correctFeedback: { backgroundColor: colors.successSoft },
  feedbackText: { flexShrink: 1, color: colors.muted, fontSize: fontSize.body },
  correctText: { color: colors.success, fontWeight: '600' },
  error: { color: colors.danger, marginTop: 16 },
});
