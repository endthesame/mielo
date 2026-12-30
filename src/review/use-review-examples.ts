import { useEffect, useRef, useState } from 'react';
import { initialExample } from './example-selection';
import type { ReviewRepository } from './review';
import type { Example } from '../vocabulary/example';

export type ReviewExamples = {
  items: Example[];
  index: number;
  select: (index: number) => void;
};

export function useReviewExamples(wordId: string | null | undefined, load: ReviewRepository['getExamples'], revision: number): ReviewExamples | null {
  // Retain only the selection across rounds, not the sentences for the whole deck.
  const choices = useRef(new Map<string, string>());
  const [page, setPage] = useState<{ wordId: string; items: Example[]; index: number } | null>(null);
  useEffect(() => {
    setPage(null);
    if (!wordId) return;
    let active = true;
    void load(wordId).then(items => {
      if (!active) return;
      const index = initialExample(items, choices.current.get(wordId));
      if (index === null) return;
      choices.current.set(wordId, items[index].id);
      setPage({ wordId, items, index });
    }).catch(error => console.warn('Could not load review examples', error));
    return () => { active = false; };
  }, [wordId, load, revision]);

  if (!page || page.wordId !== wordId) return null;
  return {
    items: page.items,
    index: page.index,
    select(index) {
      choices.current.set(page.wordId, page.items[index].id);
      setPage(current => current === page ? { ...page, index } : current);
    },
  };
}
