import { useLocalSearchParams } from 'expo-router';
import SingleDeckStudy from '@/study/SingleDeckStudy';

export default function ClozeRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <SingleDeckStudy id={id} mode="cloze" />;
}
