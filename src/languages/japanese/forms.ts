import type { FormAnalyzer } from '../word-forms';
import { openDictionary } from './dictionary';
import { locateJapanese, sameJapaneseLexemes } from './match';

export function openJapaneseAnalyzer(): FormAnalyzer | null {
  const dictionary = openDictionary();
  if (!dictionary) return null;
  return {
    async sameLexemes(expected, actual) {
      const pair = [expected, actual].map(value => value.trim().normalize('NFC'));
      if (pair.some(value => value.length > 256 || !/^[\p{L}\p{M}\p{N}]+$/u.test(value))) return false;
      const [left, right] = await dictionary.tokenizeBatch(pair);
      return sameJapaneseLexemes(left, right);
    },
    async locate(word, text) {
      const [query, sentence] = await dictionary.tokenizeBatch([word, text]);
      return locateJapanese(word, text, query, sentence);
    },
    dispose: dictionary.close,
  };
}
