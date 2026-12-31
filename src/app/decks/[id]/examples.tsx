import { useAi } from '../../../ai/connection';
import AiExamples from '../../../vocabulary/AiExamples';
import { useTranslation } from '../../../i18n/use-translation';
import { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import Button from '../../../components/Button';
import { Platform } from 'react-native';
import SuggestionsScreen from '../../../korean-examples/suggestions-screen';
import { supportsKoreanExamples } from '../../../korean-examples/suggestions';
import { useDeck } from '../../../navigation/use-deck';
import { RouteStatus } from '@/navigation/RouteStatus';

export default function DeckExamplesRoute() {
  const t = useTranslation();
  const { id, source } = useLocalSearchParams<{ id: string; source?: string }>();
  const ai = useAi();
  const { deck, loading, error } = useDeck(id);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  usePreventRemove(busy, () => {});

  function close() {
    if (router.canGoBack()) router.back();
    else if (deck) router.replace({ pathname: '/decks/[id]', params: { id: deck.id } });
    else router.replace('/decks');
  }

  return <>
    <Stack.Screen options={{
      gestureEnabled: !busy, headerBackVisible: !busy && Platform.OS !== 'ios',
      headerRight: Platform.OS === 'ios' ? () => <Button title={t("Close")} variant="text" disabled={busy} onPress={close} /> : undefined,
    }} />
    {deck && source === 'ai' && ai ? <AiExamples key={deck.id} deck={deck} onBusyChange={setBusy} onClose={close} />
      : !deck || source === 'ai' || !supportsKoreanExamples(deck) ? <RouteStatus loading={loading} action={Platform.OS === 'ios' ? null : { title: t('Close'), onPress: close }}
      message={loading ? t("Loading deck…") : error ? t("Couldn’t load the deck.") : t("Example suggestions are unavailable for this deck.")}
    /> : <SuggestionsScreen key={JSON.stringify([deck.id, deck.targetLanguage, deck.translationLanguage])}
      deck={deck} onRemaining={ai ? () => router.setParams({ source: 'ai' }) : undefined} onBusyChange={setBusy} onOpenSettings={() => router.replace('/settings/downloads')} onClose={close} />}
  </>;
}
