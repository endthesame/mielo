import { useLocalSearchParams } from 'expo-router';
import DecksScreen from '@/decks/DecksScreen';
import { deckRepository } from '@/database/deck-repository';

export default function FolderRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DecksScreen key={id} repository={deckRepository} folderId={id} />;
}
