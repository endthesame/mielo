import { useTranslation } from '../../../i18n/use-translation';
import { Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useIsFocused } from 'expo-router/react-navigation';
import { useDeck } from '../../../navigation/use-deck';
import ReviewScreen from '../../../review/ReviewScreen';
import { reviewRepository } from '../../../review/review-repository';
import Button from '../../../components/Button';

export default function ReviewRoute() {
  const t = useTranslation();
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const router = useRouter();
  const focused = useIsFocused();
  const { deck, loading, error } = useDeck(id);
  if (!focused) return null;
  if (!deck) return <View style={{ padding: 24 }}><Text>{loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Deck not found.")}</Text>{!loading && <Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} />}</View>;
  const reviewMode = mode === 'practice' ? 'practice' : 'spaced';
  return <ReviewScreen key={`${deck.id}:${reviewMode}`} deck={deck} mode={reviewMode}
    repository={reviewRepository}
    onClose={router.canGoBack() ? undefined : () => router.replace({ pathname: '/decks/[id]', params: { id: deck.id } })} />;
}
