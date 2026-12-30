import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { examplesRepository } from '../database/examples-repository';
import { readWidgets, widgetDetail } from '../database/widget-repository';
import { useTranslation } from '../i18n/use-translation';
import ExampleCarousel from '../review/ExampleCarousel';
import PronunciationButton from '../review/PronunciationButton';
import { useReviewExamples } from '../review/use-review-examples';
import { colors, fontSize, spacing } from '../theme';

type Props = { deck: string; id: string; source: string };

async function load({ deck, id, source }: Props) {
  const settings = await readWidgets();
  if (!deck || typeof id !== 'string' || settings.deckId !== deck ||
      !(source === 'home' || source === 'lock' && settings.lock)) return null;
  return widgetDetail(deck, id);
}

export default function WidgetWord({ deck, id, source }: Props) {
  const router = useRouter();
  const t = useTranslation();
  const [word, setWord] = useState<Awaited<ReturnType<typeof load>>>();
  const examples = useReviewExamples(word ? id : null, examplesRepository.list, 0);
  useEffect(() => {
    let active = true;
    load({ deck, id, source }).catch(() => null).then(result => { if (active) setWord(result); });
    return () => { active = false; };
  }, [deck, id, source]);

  function close() {
    if (router.canGoBack()) router.back();
    else if (word) router.replace({ pathname: '/decks/[id]', params: { id: deck } });
    else router.replace('/');
  }

  return <ScrollView contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
    {word ? <View style={styles.card}>
      <PronunciationButton text={word.text} language={word.language} />
      {word.reading && <Text style={styles.reading}>{word.reading}</Text>}
      <Text style={styles.translation}>{word.translation}</Text>
      {examples && <ExampleCarousel examples={examples} word={word.text} language={word.language} />}
    </View> : <Text style={styles.reading}>{word === null ? t('Word not found.') : t('Loading…')}</Text>}
    <Button title={t('Done')} variant="text" onPress={close} />
  </ScrollView>;
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.screen, gap: spacing.md, backgroundColor: colors.background },
  card: { flex: 1, justifyContent: 'center', gap: spacing.sm },
  translation: { fontSize: fontSize.heading, textAlign: 'center', color: colors.text },
  reading: { fontSize: fontSize.body, textAlign: 'center', color: colors.muted },
});
