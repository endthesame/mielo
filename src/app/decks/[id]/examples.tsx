import { useTranslation } from '../../../i18n/use-translation';
import { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import { Text } from 'react-native';
import SuggestionsScreen from '../../../korean-examples/suggestions-screen';
import { supportsKoreanExamples } from '../../../korean-examples/suggestions';
import { useDeck } from '../../../navigation/use-deck';
import { spacing } from '../../../theme';

export default function DeckExamplesRoute() {
  const t = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { deck, loading, error } = useDeck(id);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  usePreventRemove(busy, () => {});

  if (!deck || !supportsKoreanExamples(deck)) return <Text style={{ padding: spacing.screen }}>
    {loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Example suggestions are unavailable for this deck.")}
  </Text>;

  return <>
    <Stack.Screen options={{ gestureEnabled: !busy, headerBackVisible: !busy }} />
    <SuggestionsScreen key={JSON.stringify([deck.id, deck.targetLanguage, deck.translationLanguage])}
      deck={deck} onBusyChange={setBusy} onOpenSettings={() => router.replace('/settings')} onClose={() => {
      if (router.canGoBack()) router.back();
      else router.replace({ pathname: '/decks/[id]', params: { id: deck.id } });
    }} />
  </>;
}
