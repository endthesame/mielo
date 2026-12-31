import { libraryChanged } from './library-changes';
import { randomUUID } from 'expo-crypto';
import type { DeckExample, Example, ExampleDraft } from '../vocabulary/example';
import { getDatabase } from './database';

type ExampleRow = Omit<Example, 'gap' | 'corpus' | 'gapMode'> & {
  gapMode: Example['gapMode'] | null;
  gapStart: number | null; gapEnd: number | null;
  sourceType: string; source: string | null; translationOriginal: number | null;
  highlightStart: number | null; highlightEnd: number | null; grammar: string | null;
};
const exampleFields = `e.id, e.text, e.translation, e.gap_mode AS gapMode, e.gap_start AS gapStart, e.gap_end AS gapEnd,
  e.source_type AS sourceType, e.source_title AS source, e.translation_original AS translationOriginal,
  e.highlight_start AS highlightStart, e.highlight_end AS highlightEnd, e.gap_grammar AS grammar`;

function withGap<Row extends ExampleRow>(row: Row) {
  const { gapStart, gapEnd, gapMode, sourceType, source, translationOriginal, highlightStart, highlightEnd, grammar, ...fields } = row;
  const example = { ...fields, gapMode: gapMode ?? undefined };
  const gap = gapStart === null || gapEnd === null ? null : { start: gapStart, end: gapEnd };
  if (sourceType === 'ai') return { ...example, gap, grammar, ai: true };
  if (sourceType !== 'korean-corpus') return { ...example, gap, grammar };
  const highlight = highlightStart === null || highlightEnd === null ? null : { start: highlightStart, end: highlightEnd };
  return { ...example, gap, corpus: {
    source: source ?? 'Korean Learning Sentences', translationOriginal: translationOriginal === null ? null : Boolean(translationOriginal),
    highlight, grammar,
  } };
}

export async function listExamplesByDecks(deckIds: readonly string[]): Promise<DeckExample[]> {
  if (!deckIds.length) return [];
  const db = await getDatabase();
  const rows = await db.getAllAsync<ExampleRow & { wordId: string }>(`
    SELECT ${exampleFields}, e.vocabulary_id AS wordId
    FROM vocabulary_items v JOIN examples e ON e.vocabulary_id = v.id
    JOIN decks d ON d.id = v.deck_id
    WHERE v.deck_id IN (SELECT value FROM json_each(?)) AND v.deleted_at IS NULL AND d.deleted_at IS NULL
  `, JSON.stringify(deckIds));
  return rows.map(withGap);
}

export async function saveAiExamples(deck: { id: string; targetLanguage: string; translationLanguage: string },
  rows: { word: { id: string; text: string; translation: string }; example: ExampleDraft }[]) {
  const db = await getDatabase();
  let added = 0;
  await db.withExclusiveTransactionAsync(async tx => {
    for (const { word, example } of rows) {
      const result = await tx.runAsync(`INSERT INTO examples (id, vocabulary_id, text, translation, source_type, gap_start, gap_end, gap_mode, gap_grammar)
        SELECT ?, v.id, ?, ?, 'ai', ?, ?, ?, ? FROM vocabulary_items v JOIN decks d ON v.deck_id = d.id
        WHERE v.id = ? AND v.text = ? AND v.translation = ? AND d.id = ? AND d.target_language = ?
        AND d.translation_language = ? AND d.deleted_at IS NULL AND v.deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM examples WHERE vocabulary_id = v.id)`,
        randomUUID(), example.text.trim(), example.translation.trim() || null,
        example.gap?.start ?? null, example.gap?.end ?? null, example.gapMode ?? null, example.grammar ?? null,
        word.id, word.text, word.translation,
        deck.id, deck.targetLanguage, deck.translationLanguage);
      added += result.changes;
    }
  });
  if (added) libraryChanged(deck.id);
  return added;
}

export const examplesRepository = {
  async list(wordId: string): Promise<Example[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<ExampleRow>(`SELECT ${exampleFields} FROM examples e WHERE e.vocabulary_id = ? ORDER BY e.rowid`, wordId);
    return rows.map(withGap);
  },
  listByDeck: (deckId: string) => listExamplesByDecks([deckId]),
};

// Guard against editor changes while the optional analyzer was running.
export async function saveAnalyzedBlanks(updates: { previous: DeckExample; next: DeckExample; word: string }[]) {
  if (!updates.length) return;
  const db = await getDatabase();
  let changed = false;
  await db.withExclusiveTransactionAsync(async tx => {
    for (const { previous, next, word } of updates) {
      const result = await tx.runAsync(`UPDATE examples SET gap_start = ?, gap_end = ?, gap_grammar = ?, gap_mode = 'analyzed'
        WHERE id = ? AND text = ? AND gap_mode IS ? AND gap_start IS ? AND gap_end IS ?
        AND vocabulary_id IN (SELECT id FROM vocabulary_items WHERE id = ? AND text = ? AND deleted_at IS NULL)`,
        next.gap?.start ?? null, next.gap?.end ?? null, next.grammar ?? null,
        previous.id, previous.text, previous.gapMode ?? null, previous.gap?.start ?? null, previous.gap?.end ?? null,
        previous.wordId, word);
      if (result.changes) changed = true;
    }
  });
  if (changed) libraryChanged();
}
