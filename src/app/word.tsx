import { useLocalSearchParams } from 'expo-router';
import WidgetWord from '@/widgets/WidgetWord';

export default function WordRoute() {
  const { deck, id, source } = useLocalSearchParams<{ deck: string; id: string; source: string }>();
  return <WidgetWord key={JSON.stringify([deck, id, source])} deck={deck} id={id} source={source} />;
}
