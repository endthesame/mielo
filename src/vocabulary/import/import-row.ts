import type { ExampleDraft } from '../example';

export const MAX_IMPORT_ROWS = 5000;
export type WordPair = { text: string; translation: string };

export type ImportRow = WordPair & {
  line: number;
  reading: string;
  meaningNote: string;
  example?: ExampleDraft;
  separate?: boolean;
};

export function importWordKey(text: string): string {
  return text.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

export function pairKey(row: WordPair) {
  return JSON.stringify([importWordKey(row.text), importWordKey(row.translation)]);
}

// A per-batch overlay keeps the deck index reusable while editing a draft.
export class ImportIndex {
  private readonly pairs = new Set<string>();
  private readonly first = new Map<string, string>();

  constructor(existing: readonly WordPair[] = [], private readonly deck?: ImportIndex) {
    for (const row of existing) this.add(row);
  }

  private firstTranslation(word: string): string | undefined {
    return this.first.get(word) ?? this.deck?.firstTranslation(word);
  }

  private has(key: string): boolean {
    return this.pairs.has(key) || !!this.deck?.has(key);
  }

  add(row: WordPair) {
    const key = pairKey(row);
    if (this.has(key)) return { duplicate: true } as const;
    this.pairs.add(key);
    const word = importWordKey(row.text);
    const previous = this.firstTranslation(word);
    if (!previous) this.first.set(word, row.translation.trim());
    return { duplicate: false, previous } as const;
  }
}
