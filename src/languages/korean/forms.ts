import type { FormAnalyzer } from '../word-forms';
import { hasKiwiModel, tokenizeKorean, unloadKiwi } from './kiwi-model';
import { locateKorean } from './match';
import { sameKoreanLexemes } from './tokens';

export function openKoreanAnalyzer(): FormAnalyzer | null {
  if (!hasKiwiModel()) return null;
  let pending: Promise<unknown> | undefined;
  return {
    sameLexemes(expected, actual) {
      const pair = [expected, actual].map(text => text.trim().normalize('NFC'));
      if (pair.some(text => text.length > 256 || !/^[가-힣\s]+$/u.test(text))) return Promise.resolve(false);
      const result = Promise.all(pair.map(tokenizeKorean)).then(([a, b]) => sameKoreanLexemes(a, b));
      pending = result;
      return result;
    },
    locate(word, text) {
      const result = Promise.all([tokenizeKorean(word), tokenizeKorean(text)])
        .then(([query, sentence]) => locateKorean(word, text, query, sentence));
      pending = result;
      return result;
    },
    async dispose() {
      try { await pending; } finally { await unloadKiwi(); }
    },
  };
}
