import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { useDeck } from '../navigation/use-deck';
import { colors, spacing } from '../theme';
import StudySessionScreen from './StudySessionScreen';
import type { StudyMode } from './study-scope';

export default function SingleDeckStudy({ id, mode }: { id?: string; mode: StudyMode }) {
  const t = useTranslation();
  const router = useRouter();
  const { deck, loading, error } = useDeck(id);
  const decks = useMemo(() => deck ? [deck] : [], [deck]);
  if (!deck) return <View style={styles.container}>
    <Text style={styles.message}>{loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Deck not found.")}</Text>
    {!loading && <Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} />}
  </View>;
  const deckRoute = { pathname: '/decks/[id]' as const, params: { id: deck.id } };
  return <StudySessionScreen key={`${deck.id}:${mode}`} decks={decks} title={deck.name} mode={mode}
    onBack={() => router.dismissTo(deckRoute)}
    onReviewClose={router.canGoBack() ? undefined : () => router.replace(deckRoute)} />;
}

const styles = StyleSheet.create({
  container: { padding: spacing.screen },
  message: { color: colors.muted },
});
