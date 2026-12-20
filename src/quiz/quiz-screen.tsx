import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import AnswerOptions from '../practice/answer-options';
import RoundFooter from '../practice/round-footer';
import PronunciationButton from '../review/PronunciationButton';
import type { ReviewCard } from '../review/review';
import { colors, fontSize, radius, spacing } from '../theme';
import { canStartQuiz, prepareQuiz, repeatQuizQuestions, startQuizRound, type QuizMode, type QuizPool, type QuizQuestion } from './quiz';
import QuizDirectionMenu from './quiz-direction-menu';
import { defaultQuizMode, getQuizMode, setQuizMode } from './quiz-preferences';

type Round = { mode: QuizMode; questions: QuizQuestion[]; index: number; answers: string[]; usedFallback?: boolean };
type Props = {
  deckIds: readonly string[];
  loadCards: (deckIds: readonly string[]) => Promise<ReviewCard[]>;
  preferenceDeckId?: string;
  initialMode?: QuizMode;
  onModeChange?: (mode: QuizMode) => void;
};

export default function QuizScreen({ deckIds, loadCards, preferenceDeckId, initialMode = defaultQuizMode, onModeChange }: Props) {
  const t = useTranslation();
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
    Promise.all([loadCards(deckIds), preferenceDeckId ? getQuizMode(preferenceDeckId) : initialMode]).then(([cards, preferred]) => {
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
  }, [deckIds, loadCards, preferenceDeckId, initialMode, attempt]);

  const question = round?.questions[round.index];
  const selected = round?.answers[round.index];
  useEffect(() => {
    if (Platform.OS === 'ios' && question && selected !== undefined) {
      const correct = selected === question.answerKey;
      const answer = question.direction === 'word-to-translation' ? question.card.translation : question.card.text;
      AccessibilityInfo.announceForAccessibility(correct ? t("Correct.") : t("Incorrect. The correct answer is {answer}.", { answer }));
    }
  }, [question, selected]);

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
      if (preferenceDeckId) await setQuizMode(preferenceDeckId, mode);
      onModeChange?.(mode);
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
      <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load cards.")}</Text>
      <Button title={t("Try loading again")} onPress={() => { setLoadError(false); setAttempt((value) => value + 1); }} />
    </>;
  } else if (!pool) {
    content = <Text style={styles.hint}>{t("Loading cards…")}</Text>;
  } else if (!round) {
    content = <View style={styles.panel}>
      <Text style={styles.heading} accessibilityRole="header">{t("Not enough cards")}</Text>
      <Text style={styles.hint}>{t("You need at least two cards with different answers.")}</Text>
    </View>;
  } else if (question) {
    const correct = selected === question.answerKey;
    content = <>
      {round.usedFallback && round.index === 0 && (
        <Text style={styles.hint}>{t("Too few distinct answers for this direction. This round uses mixed directions.")}</Text>
      )}
      <View style={styles.panel}>
        <Text style={styles.hint}>{t("Question {current} of {total}", { current: round.index + 1, total: round.questions.length })}</Text>
        {deckIds.length > 1 && <Text style={styles.hint}>{question.card.deckName}</Text>}
        <Text style={styles.hint}>{question.direction === 'word-to-translation' ? t("Choose the translation") : t("Choose the word")}</Text>
        <Text style={styles.prompt} accessibilityRole="header">{question.prompt}</Text>
      </View>
      <AnswerOptions options={question.options} answerKey={question.answerKey} selected={selected} onChoose={choose} />
      {selected !== undefined && (
        <View style={styles.result}>
          <Text style={correct ? styles.correctLabel : styles.wrongLabel} accessibilityRole="alert">
            {correct ? t("Correct") : t("Incorrect")}
          </Text>
          <PronunciationButton key={question.card.cardId} text={question.card.text} language={question.card.targetLanguage} />
          <Text style={styles.optionLabel}>{question.card.translation}</Text>
        </View>
      )}
    </>;
  } else {
    const missed = round.questions.filter(({ answerKey }, index) => round.answers[index] !== answerKey);
    content = <>
      <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">{t("Round complete")}</Text>
        <Text style={styles.prompt}>{t("{current} of {total}", { current: round.questions.length - missed.length, total: round.questions.length })}</Text>
        <Text style={styles.hint}>{t("Correct answers")}</Text>
      </View>
      {missed.length > 0 && (
        <Button title={t("Review mistakes")} disabled={savingDirection} onPress={() => showRound(round.mode, repeatQuizQuestions(pool, missed))} />
      )}
      <Button title={t("New round")} variant={missed.length > 0 ? 'secondary' : 'primary'}
        disabled={savingDirection} onPress={() => start(round.mode)} />
      <QuizDirectionMenu value={round.mode} disabled={savingDirection}
        allowsMode={(mode) => canStartQuiz(pool, mode)}
        onChange={(mode) => { void changeDirection(mode); }} />
      {directionError && (
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t save the direction. Try again.")}</Text>
      )}
    </>;
  }

  return (
    <View style={styles.screen}>
      <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
        {content}
      </ScrollView>
      {round && question && selected !== undefined && (
        <RoundFooter title={round.index + 1 === round.questions.length ? t("Show results") : t("Next")} onPress={next} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  panel: { padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.softBlue, gap: spacing.xs },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  prompt: { color: colors.text, fontSize: 28, fontWeight: '800' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.body },
  optionLabel: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  correctLabel: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  wrongLabel: { color: colors.danger, fontSize: fontSize.caption, fontWeight: '700' },
  result: { backgroundColor: colors.surface, borderRadius: radius.card, padding: spacing.md, gap: spacing.xs },
});
