import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { DeckStatus } from '@/navigation/RouteStatus';
import { useDeck } from '../navigation/use-deck';
import StudySessionScreen from './StudySessionScreen';
import type { StudyMode } from './study-scope';

export default function SingleDeckStudy({ id, mode }: { id?: string; mode: StudyMode }) {
  const router = useRouter();
  const { deck, loading, error } = useDeck(id);
  const decks = useMemo(() => deck ? [deck] : [], [deck]);
  if (!deck) return <DeckStatus loading={loading} error={error} />;
  const deckRoute = { pathname: '/decks/[id]' as const, params: { id: deck.id } };
  return <StudySessionScreen key={`${deck.id}:${mode}`} decks={decks} title={deck.name} mode={mode}
    onBack={() => router.dismissTo(deckRoute)}
    onReviewClose={router.canGoBack() ? undefined : () => router.replace(deckRoute)} />;
}
