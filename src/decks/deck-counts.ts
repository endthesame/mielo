import type { QueueCounts } from '../review/study-load';
import type { Deck, DeckRepository } from './deck';

export type DeckCounts = Partial<Omit<QueueCounts, 'due'>> & { due: number | null; words: number | null; progress?: number | null };

// A failed count does not hide decks or other counts.
export async function loadDeckCounts(repository: DeckRepository, decks: Deck[], now: Date): Promise<Record<string, DeckCounts>> {
  if (!decks.length) return {};
  try {
    const rows = await repository.listCounts(now);
    const counts: Record<string, DeckCounts> = Object.fromEntries(rows.map(({ id, ...stats }) => [id, stats]));
    // A deck may have been deleted between loading the list and its counts.
    for (const { id } of decks) counts[id] ??= { words: 0, due: 0, progress: null };
    return counts;
  } catch (error) {
    console.warn('Could not load library counts, retrying individually:', error);
  }
  const entries = await Promise.all(decks.map(async (deck) => {
    try {
      const row = await repository.getCounts(deck.id, now);
      if (row) {
        const { id, ...stats } = row;
        return [id, stats] as const;
      }
    } catch (error) { console.warn('Could not load deck statistics', error); }
    const [due, words] = await Promise.allSettled([
      repository.countDue(deck.id, now),
      repository.countWords(deck.id),
    ]);
    if (due.status === 'rejected') console.error('Failed to load due count:', due.reason);
    if (words.status === 'rejected') console.error('Failed to load word count:', words.reason);
    return [deck.id, {
      due: due.status === 'fulfilled' ? due.value : null,
      words: words.status === 'fulfilled' ? words.value : null,
    }] as const;
  }));
  return Object.fromEntries(entries);
}
