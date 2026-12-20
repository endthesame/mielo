import { useLocalSearchParams } from 'expo-router';
import SingleDeckStudy from '@/study/SingleDeckStudy';

export default function QuizRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SingleDeckStudy id={id} mode="quiz" />;
}
