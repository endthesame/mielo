import type { ComponentType } from 'react';

export type TranslationPair = { source: string; target: string };
export type TranslationAvailability = 'installed' | 'downloadRequired' | 'unsupported' | 'unavailable' | 'simulator';
export type TranslationItem = { id: string; text: string };
export type TranslationJob = TranslationPair & {
  id: string;
  items: readonly TranslationItem[];
  allowDownload: boolean;
};

type TranslationFailure = 'downloadRequired' | 'unsupported' | 'unavailable' | 'cancelled' | 'failed';
export type TranslationUpdate = { jobId: string } & (
  | { kind: 'ready' | 'done' }
  | { kind: 'item'; itemId: string; text: string }
  | { kind: 'failed'; reason: TranslationFailure; diagnostic?: string }
);

export type TranslationEngine = {
  availability: (pair: TranslationPair) => Promise<TranslationAvailability>;
  // Mount one task per screen. Replacing the job or unmounting cancels the previous task.
  Task: ComponentType<{ job: TranslationJob; onUpdate: (event: TranslationUpdate) => void }>;
};
