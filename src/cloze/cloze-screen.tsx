import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, ActivityIndicator, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../components/Button';
import type { Deck } from '../decks/deck';
import AnswerOptions from '../practice/answer-options';
import { shuffle } from '../practice/shuffle';
import { colors, fontSize, radius, spacing } from '../theme';
import type { DeckExample } from '../vocabulary/example';
import type { VocabularyItem } from '../vocabulary/vocabulary';
import { prepareCloze, type ClozeQuestion } from './cloze-round';
import GapSentence from './gap-sentence';

export type ClozeContent = { words: VocabularyItem[]; examples: DeckExample[] };
type Props = { deck: Deck; loadContent: (deckId: string) => Promise<ClozeContent>; onBack: () => void };
type Round = { questions: ClozeQuestion[]; index: number; answers: string[] };

export default function ClozeScreen({ deck, loadContent, onBack }: Props) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [round, setRound] = useState<Round | null>(null);
  const question = round?.questions[round.index];
  const selected = round?.answers[round.index];
  const correct = selected !== undefined && selected === question?.answerKey;
  const feedback = selected === undefined ? null : correct ? 'Верно' : 'Неверно';

  useEffect(() => {
    if (Platform.OS === 'ios' && feedback && question) {
      AccessibilityInfo.announceForAccessibility(`${feedback}. ${question.before}${question.answer}${question.after}`);
    }
  }, [feedback, question]);

  useEffect(() => {
    let active = true;
    loadContent(deck.id).then(({ words, examples }) => {
      if (active) setRound({ questions: prepareCloze(words, examples, deck.targetLanguage), index: 0, answers: [] });
    }).catch((reason) => {
      if (!active) return;
      console.error('Failed to load cloze practice:', reason);
      setError(true);
    });
    return () => { active = false; };
  }, [deck.id, deck.targetLanguage, loadContent, attempt]);

  function reload() {
    setError(false);
    setRound(null);
    setAttempt((value) => value + 1);
    scroll.current?.scrollTo({ y: 0, animated: false });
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
  if (error) {
    content = <>
      <Text style={styles.wrong} accessibilityRole="alert">Не удалось загрузить примеры.</Text>
      <Button title="Повторить загрузку" onPress={reload} />
    </>;
  } else if (!round) {
    content = <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel="Загружаем примеры">
      <ActivityIndicator color={colors.primary} />
      <Text style={styles.hint}>Загружаем примеры…</Text>
    </View>;
  } else if (!round.questions.length) {
    content = <>
      <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">Пока нет подходящих заданий</Text>
        <Text style={styles.hint}>Для упражнения нужны пример с пропуском и хотя бы два разных варианта ответа. Добавьте пример или отметьте пропуск в «Материалах» у слова.</Text>
      </View>
      <Button title="Вернуться к колоде" onPress={onBack} />
    </>;
  } else if (question) {
    content = <>
      <View style={styles.panel}>
        <Text style={styles.progress}>Задание {round.index + 1} из {round.questions.length}</Text>
        <GapSentence before={question.before} after={question.after} answer={feedback ? question.answer : undefined}
          style={styles.sentence} heading />
      </View>
      <AnswerOptions key={question.exampleId} options={question.options} answerKey={question.answerKey} selected={selected} onChoose={choose} />
      {feedback && (
        <View style={styles.feedback}>
          <Text accessibilityLiveRegion="polite" style={correct ? styles.correct : styles.wrong}>{feedback}</Text>
          {question.translation && <Text style={styles.translation}>{question.translation}</Text>}
        </View>
      )}
    </>;
  } else {
    const missed = round.questions.filter(({ answerKey }, index) => round.answers[index] !== answerKey);
    content = <>
      <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">Раунд завершён</Text>
        <Text style={styles.sentence}>{round.questions.length - missed.length} из {round.questions.length}</Text>
        <Text style={styles.hint}>Правильные ответы</Text>
      </View>
      {missed.length > 0 && <Button title="Повторить ошибки" onPress={() => setRound({
        questions: shuffle(missed).map((question) => ({ ...question, options: shuffle(question.options) })),
        index: 0,
        answers: [],
      })} />}
      <Button title="Новый раунд" variant={missed.length > 0 ? 'secondary' : 'primary'} onPress={reload} />
    </>;
  }

  return (
    <View style={styles.screen}>
      <ScrollView ref={scroll} contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
        {content}
      </ScrollView>
      {round && feedback && (
        <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footer}>
          <View style={styles.footerContent}>
            <Button title={round.index + 1 === round.questions.length ? 'Показать результат' : 'Дальше'} onPress={next} />
          </View>
        </SafeAreaView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  loading: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  panel: { padding: spacing.lg, borderRadius: radius.card, backgroundColor: colors.softBlue, gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  sentence: { color: colors.text, fontSize: 24, fontWeight: '600', writingDirection: 'auto' },
  progress: { color: colors.primaryDark, fontSize: fontSize.caption, fontVariant: ['tabular-nums'] },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  feedback: { paddingHorizontal: spacing.xs, gap: spacing.xs },
  translation: { color: colors.muted, fontSize: fontSize.body },
  correct: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  wrong: { color: colors.danger, fontSize: fontSize.caption, fontWeight: '700' },
  footer: { backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  footerContent: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.sm },
});
