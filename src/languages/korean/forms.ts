import type { FormAnalyzer } from '../word-forms';
import { hasKiwiModel, tokenizeKorean, unloadKiwi } from './kiwi-model';
import { sameKoreanLexemes } from './tokens';

export function openKoreanAnalyzer(): FormAnalyzer | null {
  if (!hasKiwiModel()) return null;
  let pending: Promise<boolean> | undefined;
  return {
    sameLexemes(expected, actual) {
      const pair = [expected, actual].map(text => text.trim().normalize('NFC'));
      if (pair.some(text => text.length > 256 || !/^[가-힣\s]+$/u.test(text))) return Promise.resolve(false);
      pending = Promise.all(pair.map(tokenizeKorean)).then(([a, b]) => sameKoreanLexemes(a, b));
      return pending;
    },
    async dispose() {
      try { await pending; } finally { await unloadKiwi(); }
    },
  };
}
