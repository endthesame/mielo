import { listExamplesByDecks } from '../database/examples-repository';
import { listWordsByDecks } from '../database/vocabulary-repository';

export async function loadClozeContent(deckIds: readonly string[]) {
  const [words, examples] = await Promise.all([listWordsByDecks(deckIds), listExamplesByDecks(deckIds)]);
  return { words, examples };
}
