import { normalizeAnswer } from '../review/evaluate-answer';

const contractions: Record<string, string> = {
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'can not',
  "cannot": 'can not', "won't": 'will not', "i'm": 'i am', "you're": 'you are',
};

const dictionaryScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

export type SpeechPart = { text: string; start: number };
type Range = { start: number; end: number };

export function speechLanguage(tag: string): string {
  return tag.split(/[-_]/u, 1)[0].toLowerCase();
}

export function normalizeSpeech(text: string, language: string): string {
  let value = normalizeAnswer(text).replace(/’/gu, "'");
  if (language === 'en') value = value.replace(/[a-z]+(?:'[a-z]+)?/gu, (word) => contractions[word] ?? word);
  if (language === 'ru') value = value.replace(/ё/gu, 'е').replace(/\u0301/gu, '');
  return value.replace(/[\p{P}\p{S}]+/gu, ' ').replace(/\s+/gu, ' ').trim();
}

export function speechParts(text: string, language: string): SpeechPart[] {
  if (dictionaryScript.test(text) && typeof Intl.Segmenter === 'function') {
    const segmenter = new Intl.Segmenter(language, { granularity: 'word' });
    return Array.from(segmenter.segment(text))
      .filter((part) => part.isWordLike).map((part) => ({ text: part.segment, start: part.index }));
  }
  return Array.from(text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu),
    (match) => ({ text: match[0], start: match.index }));
}

// Receives normalized text. Korean allows internal spacing differences while retaining outer boundaries.
export function createSpeechMatcher(heard: string, language: string) {
  const korean = language === 'ko';
  const words = speechParts(heard, language);
  const ends = new Set(words.map(({ start, text }) => start + text.length));

  return function* matches(expected: string): Generator<Range> {
    if (!expected) return;
    const compact = korean ? expected.replace(/ /gu, '') : expected;
    for (const [index, word] of words.entries()) {
      const end = word.start + expected.length;
      if (heard.startsWith(expected, word.start) && ends.has(end)) {
        yield { start: word.start, end };
        continue;
      }
      if (!korean) continue;
      let offset = 0;
      for (let cursor = index; cursor < words.length; cursor++) {
        const current = words[cursor];
        if (!compact.startsWith(current.text, offset)) break;
        offset += current.text.length;
        if (offset === compact.length) {
          yield { start: word.start, end: current.start + current.text.length };
          break;
        }
      }
    }
  };
}
