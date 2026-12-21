import { Redirect, useLocalSearchParams } from 'expo-router';
import StudyHub from '@/study/StudyHub';
import { useStudyDrafts } from '@/study/study-drafts';

export default function StudyRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const draft = useStudyDrafts().get(id);
  return draft ? <StudyHub key={id} id={id} draft={draft} /> : <Redirect href="/decks" />;
}
