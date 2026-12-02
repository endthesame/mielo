import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { useDeck } from '../../../navigation/use-deck';
import QuizScreen from '../../../quiz/quiz-screen';
import { reviewRepository } from '../../../review/review-repository';
import { spacing } from '../../../theme';

export default function QuizRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { deck, loading, error } = useDeck(id);

  if (!deck) {
    return (
      <View style={{ padding: spacing.screen }}>
        <Text>{loading ? 'Загружаем колоду…' : error ? 'Не удалось загрузить колоду.' : 'Колода не найдена.'}</Text>
      </View>
    );
  }

  return <QuizScreen key={deck.id} deck={deck} loadCards={reviewRepository.getPracticeCards} />;
}
