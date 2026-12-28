import { useTranslation } from '../../../i18n/use-translation';
import { Text, View } from 'react-native';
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
  if (!deck) return <View style={{ padding: 24 }}><Text>{loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Deck not found.")}</Text>{!loading && <Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} />}</View>;
  return <VocabularyScreen key={deck.id} deck={deck} repository={vocabularyRepository} getCounts={deckRepository.getCounts} onReview={(mode) => {
    router.push({ pathname: '/decks/[id]/review', params: { id: deck.id, mode } });
  }} onQuiz={() => router.push({ pathname: '/decks/[id]/quiz', params: { id: deck.id } })}
    onFindExamples={supportsKoreanExamples(deck) ? () => router.push({ pathname: '/decks/[id]/examples', params: { id: deck.id } }) : undefined}
    onCloze={() => router.push({ pathname: '/decks/[id]/cloze', params: { id: deck.id } })} />;
}
