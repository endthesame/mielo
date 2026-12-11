import { useTranslation } from '../../../i18n/use-translation';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import ClozeScreen from '@/cloze/cloze-screen';
import { examplesRepository } from '@/database/examples-repository';
import { vocabularyRepository } from '@/database/vocabulary-repository';
import { useDeck } from '@/navigation/use-deck';
import { spacing } from '@/theme';

async function loadContent(deckId: string) {
  const [words, examples] = await Promise.all([
    vocabularyRepository.listByDeck(deckId),
    examplesRepository.listByDeck(deckId),
  ]);
  return { words, examples };
}

export default function ClozeRoute() {
  const t = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { deck, loading, error } = useDeck(id);

  if (!deck) {
    return (
      <View style={{ padding: spacing.screen }}>
        <Text>{loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Deck not found.")}</Text>
      </View>
    );
  }

  return <ClozeScreen key={deck.id} deck={deck} loadContent={loadContent}
    onBack={() => router.dismissTo({ pathname: '/decks/[id]', params: { id: deck.id } })} />;
}
