import { useEffect, useReducer, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Rating, type Grade } from 'ts-fsrs';
import type { Deck } from '../decks/deck';
import type { DueCard, ReviewCard, ReviewMode, ReviewRepository } from './review';
import VoiceAnswer from './VoiceAnswer';
import { matchesAnswer } from './evaluate-answer';
import { matchLiveAnswer } from './live-match';
import { imageUri } from '../media/media-store';
import { getVoiceEnabled } from '../settings/settings-repository';
import { speechEngine, supportsLiveLanguage } from '../speech';
import { colors, spacing, radius, fontSize } from '../theme';
import Button from '../components/Button';
import { initialReviewFlow, reviewFlowReducer, type RecallChoice } from './review-flow';
import SwipeCard from './SwipeCard';
import { usePreventRemove } from 'expo-router/react-navigation';
import { Stack } from 'expo-router';

const ratings: { title: string; value: Grade }[] = [
  { title: 'Снова', value: Rating.Again }, { title: 'Трудно', value: Rating.Hard },
  { title: 'Хорошо', value: Rating.Good }, { title: 'Легко', value: Rating.Easy },
];

type ReviewSession =
  | { mode: 'spaced'; cards: DueCard[] }
  | { mode: 'practice'; cards: ReviewCard[] };

type Props = { deck: Deck; mode: ReviewMode; repository: ReviewRepository; onClose?: () => void };

export default function ReviewScreen({ deck, mode, repository, onClose }: Props) {
  const [session, setSession] = useState<ReviewSession | null>(null);
  const [position, setPosition] = useState(0);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [flow, dispatch] = useReducer(reviewFlowReducer, initialReviewFlow);
  const [answer, setAnswer] = useState('');
  const [showAnswerEditor, setShowAnswerEditor] = useState(false);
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
          ? { mode, cards: await repository.getPracticeCards(deck.id) }
          : { mode, cards: await repository.getDueCards(deck.id, new Date()) };
        if (active) setSession(next);
      } catch (err) {
        if (!active) return;
        console.error('Failed to load reviews:', err);
        setError('Не удалось загрузить карточки.');
      }
    }
    void load();
    return () => { active = false; };
  }, [deck.id, loadAttempt, mode, repository]);
  useEffect(() => { getVoiceEnabled().then(setVoiceEnabled).catch((err) => console.error('Failed to read voice settings:', err)); }, []);
  const card = session?.cards[position];
  const isPractice = mode === 'practice';
  const finishedPractice = isPractice && position > 0;
  const voiceSupported = supportsLiveLanguage(speechEngine.getCapabilities(), deck.targetLanguage);
  function selfAssess(choice: RecallChoice) {
    if (revealLocked.current) return;
    revealLocked.current = true;
    Keyboard.dismiss();
    dispatch({ type: 'self-assessment', choice });
  }
  function showAnswer() {
    if (revealLocked.current) return;
    revealLocked.current = true;
    Keyboard.dismiss();
    setShowAnswerEditor(Boolean(answer.trim()));
    dispatch({ type: 'show-answer' });
  }
  function resetAnswer() {
    revealLocked.current = false;
    setShowAnswerEditor(false);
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
    } catch (err) { console.error('Failed to submit review:', err); setError('Не удалось сохранить оценку. Обновите очередь и попробуйте ещё раз.'); }
    finally { busy.current = false; setSaving(false); }
  }
  const alternatives = card ? JSON.parse(card.acceptedAnswers) as string[] : [];
  const variants = card ? [card.text, card.reading, ...alternatives] : [];
  const feedback = card && answer.trim() ? (
    matchesAnswer(answer, card.text, card.reading, alternatives) ? 'Ответ совпал.'
      : matchLiveAnswer(answer, variants) === 'fuzzy' ? 'Ответ похож на правильный. Сравните с карточкой.'
      : 'Ответ отличается. Сравните с карточкой.'
  ) : null;

  return <>
    <Stack.Screen options={{ title: isPractice ? 'Все карточки' : 'Интервальное повторение', gestureEnabled: !saving, headerBackVisible: !saving }} />
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" contentContainerStyle={styles.container}>
    {onClose && <Button title="К колоде" variant="text" onPress={onClose} disabled={saving} style={styles.textButton} />}
    <Text style={styles.deckName}>{deck.name}</Text>
    {!session && !error && <Text>Загружаем…</Text>}
    {session && !card && !error && <>
      <View style={styles.card}>
        <Text style={styles.cue} accessibilityRole="header">
          {isPractice ? (finishedPractice ? 'Все карточки пройдены' : 'В колоде пока нет карточек') : 'На сегодня всё'}
        </Text>
        {!isPractice && <Text style={styles.hint}>Карточек к повторению сейчас нет.</Text>}
      </View>
      {finishedPractice && <Button title="Начать заново" onPress={reload} />}
      {!isPractice && <Button title="Обновить" variant="text" onPress={reload} />}
    </>}
    {session && card && <>
      {!isPractice && <Text style={styles.hint}>Осталось в этой сессии: {session.cards.length - position}</Text>}
      <SwipeCard key={card.cardId} cue={card.translation} image={card.imageName ? imageUri(card.imageName) : undefined} revealed={flow.revealed} answer={card.text} language={deck.targetLanguage} reading={card.reading} note={card.meaningNote} example={card.example} onReveal={showAnswer} onRecall={selfAssess} />
      {!flow.revealed ? <>
        <View style={styles.entry}><TextInput style={[styles.input, styles.entryInput]} placeholder="Введите ответ" placeholderTextColor={colors.muted} value={answer} onChangeText={setAnswer} onSubmitEditing={showAnswer} returnKeyType="done" accessibilityLabel="Введите ответ" />
        {voiceEnabled && voiceSupported && <VoiceAnswer key={card.cardId}
          language={deck.targetLanguage} variants={variants}
          onResult={(text) => { if (!revealLocked.current) setAnswer(text); }} onMatch={(text, kind) => {
            if (revealLocked.current) return;
            revealLocked.current = true;
            setAnswer(text);
            setShowAnswerEditor(true);
            dispatch({ type: 'speech-match', kind });
          }} />}</View>
        {voiceEnabled && !voiceSupported && <Text style={styles.hint}>Текущая модель не поддерживает голосовой ответ на этом языке. Вы можете ответить текстом или отметить, вспомнили ли слово.</Text>}
        {answer.trim() !== '' && <Pressable style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" onPress={showAnswer}><Text style={styles.link}>Проверить ответ</Text></Pressable>}
      </> : <>
        {flow.recall && <Text style={styles.hint}>{flow.recall === 'remembered' ? 'Вы отметили, что вспомнили слово.' : 'Вы отметили, что не вспомнили слово.'}</Text>}
        {showAnswerEditor && <><Text style={styles.hint}>Ваш ответ · можно исправить</Text>
          <TextInput accessibilityLabel="Ваш ответ" style={styles.input} value={answer} onChangeText={(value) => { setAnswer(value); dispatch({ type: 'edit-answer' }); }} />
          {feedback && <Text style={styles.hint}>{feedback}</Text>}</>}
        {!isPractice && <>
          <Text style={styles.hint}>Как хорошо вы вспомнили слово?</Text>
          <Text style={styles.hint}>Снова — не вспомнил · Трудно — с усилием{ '\n' }Хорошо — уверенно · Легко — без усилий</Text>
        </>}
        {isPractice ? (
          <Button title={position === session.cards.length - 1 ? 'Завершить' : 'Дальше'} onPress={nextPracticeCard} />
        ) : (
          <View style={styles.ratings}>{ratings.map((rating) => <Pressable key={rating.value} accessibilityRole="button" accessibilityState={{ disabled: saving, busy: saving }} style={({ pressed }) => [styles.rating, saving && styles.disabled, pressed && styles.pressed]} disabled={saving} onPress={() => submit(rating.value)}><Text style={styles.ratingText}>{rating.title}</Text></Pressable>)}</View>
        )}
        <Button title="Ответить заново" variant="text" onPress={() => { Keyboard.dismiss(); setAnswer(''); resetAnswer(); }} disabled={saving} style={styles.textButton} />
      </>}
    </>}
    {error && <>
      <Text style={styles.error} accessibilityRole="alert">{error}</Text>
      <Button title={session ? 'Обновить очередь' : 'Повторить загрузку'} variant="text" onPress={reload} />
    </>}
    </ScrollView>
  </>;
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen },
  deckName: { color: colors.muted, fontSize: fontSize.body, fontWeight: '600' },
  textButton: { alignSelf: 'flex-start', paddingHorizontal: 0 }, disabled: { opacity: 0.45 }, pressed: { opacity: 0.7 },
  link: { color: colors.primaryDark, paddingVertical: 12, fontWeight: '600' }, hint: { color: colors.muted, marginVertical: 12, lineHeight: 21 },
  card: { backgroundColor: colors.surface, borderRadius: 24, padding: 24, minHeight: 190, justifyContent: 'center', marginVertical: 12, borderBottomWidth: 4, borderBottomColor: colors.border },
  cue: { color: colors.text, fontSize: 30, fontWeight: '700' },
  input: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.input, padding: 14, marginBottom: spacing.md, fontSize: fontSize.body },
  entry: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 16, flexWrap: 'wrap' }, entryInput: { flexGrow: 1, flexBasis: '65%' },
  ratings: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  rating: { flexBasis: '44%', flexGrow: 1, minHeight: 48, padding: 16, backgroundColor: colors.softBlue, borderRadius: 14, alignItems: 'center' }, ratingText: { color: colors.primaryDark, fontWeight: '700' },
  error: { color: colors.danger, marginTop: 16 },
});
