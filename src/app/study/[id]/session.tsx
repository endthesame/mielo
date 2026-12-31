import { Redirect, Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { deckRepository } from '@/database/deck-repository';
import type { Deck } from '@/decks/deck';
import { useTranslation } from '@/i18n/use-translation';
import StudySessionScreen from '@/study/StudySessionScreen';
import StudyUnavailable from '@/study/StudyUnavailable';
import { useStudyDrafts } from '@/study/study-drafts';
import { parseStudyMode, type StudyDraft, type StudyMode } from '@/study/study-scope';

export default function GroupSessionRoute() {
  const { id, mode } = useLocalSearchParams<{ id: string; mode?: string }>();
  const draft = useStudyDrafts().get(id);
  const studyMode = parseStudyMode(mode);
  if (!draft) return <Redirect href="/decks" />;
  if (!studyMode) return <Redirect href={{ pathname: '/study/[id]', params: { id } }} />;
  return <GroupSession key={`${id}:${studyMode}`} draft={draft} mode={studyMode} />;
}

function GroupSession({ draft, mode }: { draft: StudyDraft; mode: StudyMode }) {
  const router = useRouter();
  const t = useTranslation();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState(false);
  const [initialMode] = useState(draft.quizMode);
  const ids = draft.scope.deckIds;
  useEffect(() => {
    let active = true;
    deckRepository.listByIds(ids).then((value) => { if (active) setDecks(value); }).catch((reason) => {
      if (!active) return;
      console.error('Failed to validate study decks:', reason);
      setError(true);
    });
    return () => { active = false; };
  }, [ids, attempt]);

  const title = t(mode === 'quiz' ? "Multiple choice" : mode === 'cloze' ? "Fill in the blank" : mode === 'practice' ? "All cards" : "Spaced repetition");
  return <>
    <Stack.Screen options={{ title }} />
    {decks?.length ? <StudySessionScreen grouped decks={decks} mode={mode} title={t("Study together")}
      clozeMode={draft.clozeMode} quizMode={initialMode} onQuizModeChange={(value) => { draft.quizMode = value; }} onBack={() => router.back()} /> :
      <StudyUnavailable loading={!decks && !error} error={error} onRetry={() => { setError(false); setAttempt((value) => value + 1); }} />}
  </>;
}
