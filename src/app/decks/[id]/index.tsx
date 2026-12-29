import { useTranslation } from '../../../i18n/use-translation';
import { useAi } from '../../../ai/connection';
import { Alert, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useDeck } from '../../../navigation/use-deck';
import VocabularyScreen from '../../../vocabulary/VocabularyScreen';
import { deckRepository } from '../../../database/deck-repository';
import { vocabularyRepository } from '../../../database/vocabulary-repository';
import { supportsKoreanExamples } from '../../../korean-examples/suggestions';
import Button from '../../../components/Button';

export default function DeckRoute() {
  const t = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { deck, loading, error } = useDeck(id);
  const ai = useAi();
  if (!deck) return <View style={{ padding: 24 }}><Text>{loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Deck not found.")}</Text>{!loading && <Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} />}</View>;
  const corpus = supportsKoreanExamples(deck);
  const deckId = deck.id;
  function findExamples() {
    const open = (source: string) => router.push({ pathname: '/decks/[id]/examples', params: { id: deckId, source } });
    if (!corpus || !ai) return open(corpus ? 'corpus' : 'ai');
    Alert.alert(t('Find examples'), undefined, [
      { text: t('Korean corpus'), onPress: () => open('corpus') },
      { text: t('AI examples'), onPress: () => open('ai') },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  }
  return <VocabularyScreen key={deck.id} deck={deck} repository={vocabularyRepository} getCounts={deckRepository.getCounts} onReview={(mode, start) => {
    router.push({ pathname: '/decks/[id]/review', params: { id: deck.id, mode, start } });
  }} onQuiz={() => router.push({ pathname: '/decks/[id]/quiz', params: { id: deck.id } })}
    onFindExamples={corpus || ai ? findExamples : undefined}
    onCloze={() => router.push({ pathname: '/decks/[id]/cloze', params: { id: deck.id } })} />;
}
