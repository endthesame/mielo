import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { randomUUID } from 'expo-crypto';
import type { StudyDraft, StudyScope } from './study-scope';

function createDrafts() {
  const drafts = new Map<string, StudyDraft>();
  return {
    create(scope: StudyScope) {
      const id = randomUUID();
      drafts.set(id, { scope, quizMode: 'mixed', clozeMode: 'choice' });
      return id;
    },
    get: (id: string) => drafts.get(id),
    remove: (id: string) => { drafts.delete(id); },
  };
}

const StudyDraftsContext = createContext<ReturnType<typeof createDrafts> | null>(null);

export function StudyDraftsProvider({ children }: { children: ReactNode }) {
  const drafts = useMemo(createDrafts, []);
  return <StudyDraftsContext.Provider value={drafts}>{children}</StudyDraftsContext.Provider>;
}

export function useStudyDrafts() {
  const drafts = useContext(StudyDraftsContext);
  if (!drafts) throw new Error('Missing StudyDraftsProvider');
  return drafts;
}
