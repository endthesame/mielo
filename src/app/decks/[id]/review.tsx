import { useLocalSearchParams } from 'expo-router';
import SingleDeckStudy from '@/study/SingleDeckStudy';

export default function ReviewRoute() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  return <SingleDeckStudy id={id} mode={mode === 'practice' ? 'practice' : 'spaced'} />;
}
