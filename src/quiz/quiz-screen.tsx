import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import type { Deck } from '../decks/deck';
import PronunciationButton from '../review/PronunciationButton';
import type { ReviewCard } from '../review/review';
import { colors, fontSize, radius, spacing } from '../theme';
import { canStartQuiz, prepareQuiz, repeatQuizQuestions, startQuizRound, type QuizMode, type QuizPool, type QuizQuestion } from './quiz';
import QuizDirectionMenu from './quiz-direction-menu';
import { defaultQuizMode, getQuizMode, setQuizMode } from './quiz-preferences';

type Round = { mode: QuizMode; questions: QuizQuestion[]; index: number; answers: string[]; usedFallback?: boolean };
type Props = { deck: Deck; loadCards: (deckId: string) => Promise<ReviewCard[]> };

export default function QuizScreen({ deck, loadCards }: Props) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [pool, setPool] = useState<QuizPool | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [round, setRound] = useState<Round | null>(null);
  const [savingDirection, setSavingDirection] = useState(false);
  const [directionError, setDirectionError] = useState(false);
  const directionPending = useRef(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadCards(deck.id), getQuizMode(deck.id)]).then(([cards, preferred]) => {
      if (!active) return;
      const nextPool = prepareQuiz(cards);
      const mode = canStartQuiz(nextPool, preferred) ? preferred : defaultQuizMode;
      const questions = startQuizRound(nextPool, mode);
      setPool(nextPool);
      if (questions.length > 0) {
        setRound({ mode, questions, index: 0, answers: [], usedFallback: mode !== preferred });
      }
    }).catch((error) => {
      if (!active) return;
      console.error('Failed to load quiz cards:', error);
      setLoadError(true);
    });
    return () => { active = false; };
  }, [deck.id, loadCards, attempt]);

  const question = round?.questions[round.index];
  const selected = round?.answers[round.index];

  function showRound(mode: QuizMode, questions: QuizQuestion[]) {
    setDirectionError(false);
    setRound({ mode, questions, index: 0, answers: [] });
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function start(mode: QuizMode) {
    if (!pool) return;
    showRound(mode, startQuizRound(pool, mode));
  }

  async function changeDirection(mode: QuizMode) {
    if (directionPending.current || !pool || !canStartQuiz(pool, mode)) return;
    directionPending.current = true;
    setSavingDirection(true);
    setDirectionError(false);
    try {
      await setQuizMode(deck.id, mode);
      start(mode);
    } catch (error) {
      console.error('Failed to save quiz direction:', error);
      setDirectionError(true);
    } finally {
      directionPending.current = false;
      setSavingDirection(false);
    }
  }

  function choose(key: string) {
    setRound((current) => {
      if (!current || current.index !== round?.index || current.answers.length !== current.index) return current;
      return { ...current, answers: [...current.answers, key] };
    });
  }

  function next() {
    setRound((current) => {
      if (!current || current.index !== round?.index || current.answers.length <= current.index) return current;
      return { ...current, index: current.index + 1 };
    });
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  let content;
  if (loadError) {
    content = <>
      <Text style={styles.error} accessibilityRole="alert">Не удалось загрузить карточки.</Text>
      <Button title="Повторить загрузку" onPress={() => { setLoadError(false); setAttempt((value) => value + 1); }} />
    </>;
  } else if (!pool) {
    content = <Text style={styles.hint}>Загружаем карточки…</Text>;
  } else if (!round) {
    content = <View style={styles.panel}>
      <Text style={styles.heading} accessibilityRole="header">Недостаточно карточек</Text>
      <Text style={styles.hint}>Для вопросов нужны хотя бы две карточки с разными вариантами ответа.</Text>
    </View>;
  } else if (question) {
    const correct = selected === question.answerKey;
    content = <>
      {round.usedFallback && round.index === 0 && (
        <Text style={styles.hint}>Для выбранного направления не хватает разных ответов. Раунд начат вперемешку.</Text>
      )}
      <View style={styles.panel}>
        <Text style={styles.hint}>Вопрос {round.index + 1} из {round.questions.length}</Text>
        <Text style={styles.hint}>{question.direction === 'word-to-translation' ? 'Выберите перевод' : 'Выберите слово'}</Text>
        <Text style={styles.prompt} accessibilityRole="header">{question.prompt}</Text>
      </View>
      <View style={styles.options}>
        {question.options.map(({ key, label }) => {
          const isCorrect = selected !== undefined && key === question.answerKey;
          const isWrong = selected === key && !isCorrect;
          return (
            <Pressable key={key} accessibilityRole="button"
              accessibilityState={{ disabled: selected !== undefined, selected: selected === key }}
              disabled={selected !== undefined} onPress={() => choose(key)}
              style={({ pressed }) => [styles.option, isCorrect && styles.correct, isWrong && styles.wrong, pressed && styles.pressed]}>
              <Text style={styles.optionLabel}>{label}</Text>
              {isCorrect && <Text style={styles.correctLabel}>Правильный ответ</Text>}
              {isWrong && <Text style={styles.wrongLabel}>Ваш ответ</Text>}
            </Pressable>
          );
        })}
      </View>
      {selected !== undefined && (
        <View style={styles.result}>
          <Text style={correct ? styles.correctLabel : styles.wrongLabel} accessibilityRole="alert">
            {correct ? 'Верно' : 'Неверно'}
          </Text>
          <PronunciationButton key={question.card.cardId} text={question.card.text} language={deck.targetLanguage} />
          <Text style={styles.optionLabel}>{question.card.translation}</Text>
          <Button title={round.index + 1 === round.questions.length ? 'Показать результат' : 'Дальше'} onPress={next} />
        </View>
      )}
    </>;
  } else {
    const missed = round.questions.filter(({ answerKey }, index) => round.answers[index] !== answerKey);
    content = <>
      <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">Раунд завершён</Text>
        <Text style={styles.prompt}>{round.questions.length - missed.length} из {round.questions.length}</Text>
        <Text style={styles.hint}>Правильные ответы</Text>
      </View>
      {missed.length > 0 && (
        <Button title="Повторить ошибки" disabled={savingDirection} onPress={() => showRound(round.mode, repeatQuizQuestions(pool, missed))} />
      )}
      <Button title="Новый раунд" variant={missed.length > 0 ? 'secondary' : 'primary'}
        disabled={savingDirection} onPress={() => start(round.mode)} />
      <QuizDirectionMenu value={round.mode} disabled={savingDirection}
        allowsMode={(mode) => canStartQuiz(pool, mode)}
        onChange={(mode) => { void changeDirection(mode); }} />
      {directionError && (
        <Text style={styles.error} accessibilityRole="alert">Не удалось сохранить направление. Попробуйте ещё раз.</Text>
      )}
    </>;
  }

  return (
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
      {content}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  panel: { padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.softBlue, gap: spacing.xs },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  prompt: { color: colors.text, fontSize: 28, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.body },
  options: { gap: spacing.xs },
  option: {
    minHeight: 52, padding: spacing.md, borderRadius: radius.button, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center', gap: spacing.xs,
  },
  optionLabel: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  correct: { backgroundColor: colors.softBlue, borderColor: colors.primary },
  wrong: { backgroundColor: colors.peach, borderColor: colors.danger },
  correctLabel: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  wrongLabel: { color: colors.danger, fontSize: fontSize.caption, fontWeight: '700' },
  result: { backgroundColor: colors.surface, borderRadius: radius.card, padding: spacing.md, gap: spacing.xs },
});
