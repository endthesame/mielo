import { deckPreference } from '../practice/deck-preference';
import type { ClozeMode } from './cloze-round';

export const clozeModes = [
  { key: 'choice', label: 'Choose an answer' },
  { key: 'type', label: 'Type the answer' },
] as const;

export const clozePreference = deckPreference<ClozeMode>('cloze_mode', clozeModes, 'choice');
