import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { createFormSession } from '../languages/word-forms';
import AnswerOptions from '../practice/answer-options';
import TranslatableSentence from '../practice/translatable-sentence';
import QuestionCard from '../practice/question-card';
import RoundFooter from '../practice/round-footer';
import SessionProgress from '../practice/session-progress';
import SessionSummary from '../practice/session-summary';
import { shuffle } from '../practice/shuffle';
import { colors, fontSize, radius, spacing } from '../theme';
import { playSuccessHaptic } from '../utils/haptics';
import { checkClozeInput, summarizeCloze, type ClozeAnswer } from './cloze-answer';
import ClozeInput from './cloze-input';
import type { createClozeRound } from './cloze-study';
import GapSentence from './gap-sentence';

type PreparedRound = ReturnType<typeof createClozeRound>;
type Props = { loadQuestions: () => Promise<PreparedRound>; onBack: () => void; grouped?: boolean };
type Round = PreparedRound & { index: number; answers: ClozeAnswer[]; firstAttempt?: { correct: number; total: number } };
const labels = {
  correct: 'Correct', incorrect: 'Incorrect', different: 'In the example',
  form: 'Same word, different form', revealed: 'In the example',
} as const;

export default function ClozeScreen({ loadQuestions, onBack, grouped }: Props) {
  const t = useTranslation();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const [hint, setHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = useRef<ReturnType<typeof createFormSession> | null>(null);
  const checking = useRef(false);
  const question = round?.questions[round.index];
  const answer = round?.answers[round.index];
  const correct = answer?.result === 'correct';
  const feedback = answer && t(labels[answer.result]);

  useEffect(() => {
    if (Platform.OS === 'ios' && feedback && question) {
      AccessibilityInfo.announceForAccessibility(`${feedback}. ${question.before}${question.answer}${question.after}`);
    }
  }, [feedback, question]);

  useEffect(() => {
    let active = true;
    setRound(null);
    setError(false);
    setHint(false);
    setBusy(false);
    loadQuestions().then(prepared => {
      if (active) setRound({ ...prepared, index: 0, answers: [] });
    }).catch(reason => {
      if (!active) return;
      console.error('Failed to load cloze practice:', reason);
      setError(true);
    });
    return () => { active = false; };
  }, [loadQuestions, attempt]);

  const typing = round?.mode === 'type' && !!question;
  useEffect(() => {
    if (!typing) return;
    const forms = createFormSession();
    session.current = forms;
    return () => {
      session.current = null;
      checking.current = false;
      forms.dispose();
    };
  }, [typing]);

  function top() {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function reload() {
    setAttempt(value => value + 1);
    top();
  }

  function submit(value: ClozeAnswer) {
    setRound(current => {
      if (!current || current !== round || current.answers.length !== current.index) return current;
      return { ...current, answers: [...current.answers, value] };
    });
  }

  async function check(text: string) {
    const forms = session.current;
    if (!forms || !question || checking.current || answer) return;
    checking.current = true;
    setBusy(true);
    try {
      const result = await checkClozeInput(question, text, forms.sameLexemes);
      if (forms !== session.current) return;
      submit(result);
      if (result.result === 'correct') void playSuccessHaptic();
      top();
    } finally {
      if (forms === session.current) {
        checking.current = false;
        setBusy(false);
      }
    }
  }

  function next() {
    if (!round || !answer) return;
    setHint(false);
    setRound({ ...round, index: round.index + 1 });
    top();
  }

  let content;
  if (error) {
    content = <>
      <Text style={styles.wrong} accessibilityRole="alert">{t("Couldn’t load examples.")}</Text>
      <Button title={t("Try loading again")} onPress={reload} />
    </>;
  } else if (!round) {
    content = <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={t("Loading examples")}>
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.hint}>{t("Loading examples…")}</Text>
    </View>;
  } else if (!round.questions.length) {
    content = <>
      <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">{t("No exercises available yet")}</Text>
        <Text style={styles.hint}>{t("Add an example in the card editor and mark the word or phrase to hide.")}</Text>
      </View>
      <Button title={grouped ? t("Back to study") : t("Back to deck")} onPress={onBack} />
    </>;
  } else if (question) {
    content = <>
      <SessionProgress current={round.index + 1} total={round.questions.length} />
      <QuestionCard key={round.index} advancing={round.index > 0} label={feedback}
        result={answer ? (correct ? 'correct' : 'incorrect') : undefined}>
        {grouped && <Text style={styles.hint}>{question.deckName}</Text>}
        <TranslatableSentence translation={question.translation} revealed={!!answer}
          label={t('{before} blank {after}', { before: question.before, after: question.after })}>
          <GapSentence before={question.before} after={question.after} answer={answer && question.answer}
            style={styles.sentence} heading />
        </TranslatableSentence>
      </QuestionCard>
      {answer?.via === 'typed' && !correct && <Text style={styles.comparison}>
        {t('Compared answer: {heard} → {expected}', { heard: answer.text, expected: question.answer })}
      </Text>}
      {typing && !hint && !answer && <>
        {round.fallback && round.index === 0 && <Text style={styles.hint}>
          {t('There aren’t enough choices. Type the missing text for this round.')}
        </Text>}
        <ClozeInput key={question.exampleId} busy={busy} onCheck={check}
          onHint={question.options.length ? () => setHint(true) : undefined}
          onReveal={() => { submit({ via: 'reveal', result: 'revealed' }); top(); }} />
      </>}
      {(!typing || hint) && <AnswerOptions key={question.exampleId} options={question.options} answerKey={question.answerKey}
        selected={answer && 'key' in answer ? answer.key : undefined}
        onChoose={key => submit({ via: hint ? 'hint' : 'choice', key, result: key === question.answerKey ? 'correct' : 'incorrect' })} />}
    </>;
  } else {
    const missed = round.questions.filter((_, index) => round.answers[index].result !== 'correct');
    const stats = summarizeCloze(round.answers);
    content = <>
      <SessionSummary title={t("Round complete")} completed={round.questions.length} correct={stats.correct} />
      {round.mode === 'type' && <Text style={styles.comparison}>
        {t('Correct without hints: {count}', { count: stats.independent })}
        {stats.hinted > 0 && '\n' + t('Correct with choices: {count}', { count: stats.hinted })}
        {stats.revealed > 0 && '\n' + t('Answers revealed: {count}', { count: stats.revealed })}
      </Text>}
      {round.firstAttempt && <Text style={styles.comparison}>
        {t('First attempt: {correct} of {total}', round.firstAttempt)}
      </Text>}
      {missed.length > 0 && <Button title={t("Review mistakes")} onPress={() => { setRound({
        ...round, fallback: false,
        firstAttempt: round.firstAttempt ?? { correct: stats.correct, total: round.questions.length },
        questions: shuffle(missed).map(item => ({ ...item, options: shuffle(item.options) })),
        index: 0, answers: [],
      }); top(); }} />}
      <Button title={t("New round")} variant={missed.length > 0 ? 'secondary' : 'primary'} onPress={reload} />
    </>;
  }

  return <View style={styles.screen}>
    <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}
      automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      {content}
    </ScrollView>
    {round && answer && (
      <RoundFooter title={round.index + 1 === round.questions.length ? t("Show results") : t("Next")} onPress={next} />
    )}
  </View>;
}

const styles = StyleSheet.create({
  comparison: { textAlign: 'center', color: colors.muted, fontSize: fontSize.body, lineHeight: 24 },
  screen: { flex: 1 },
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  panel: { padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.primarySoft, gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  sentence: { color: colors.text, fontSize: 24, fontWeight: '700', textAlign: 'center', writingDirection: 'auto' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  wrong: { color: colors.danger, fontSize: fontSize.caption, fontWeight: '700' },
});
