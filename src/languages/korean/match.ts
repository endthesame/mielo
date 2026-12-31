import { searchTokens, type Morpheme, type SearchToken } from './tokens';
import { createGapMatcher, type ClozeGap } from '../../cloze/cloze-gap';

export type CorpusToken = [lemma: string, pos: string, start: number, end: number];
export type Match = { highlight: ClozeGap; gap: ClozeGap | null; grammar: string | null };
const matcher = createGapMatcher('ko');

export const normalizeExample = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const surfaceTerms = (text: string) => normalizeExample(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function gapAndGrammar(text: string, word: string, highlight: ClozeGap, tokens: CorpusToken[], locations: number): Match {
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const first = words.find((part) => part.index <= highlight.start && part.index + part[0].length > highlight.start);
  const last = words.find((part) => part.index < highlight.end && part.index + part[0].length >= highlight.end);
  const gap = first && last && locations === 1
    ? matcher.resolve(text, word, { start: first.index, end: last.index + last[0].length }) : null;
  const inside = gap ? tokens.filter(([, , start, end]) => start >= gap.start && end <= gap.end && end > start) : [];
  // Compare phrases by their lexical POS and the same visible endings in each component.
  const signature = inside.map(([, pos, , end], index) => {
    const next = inside[index + 1]?.[2] ?? gap?.end ?? end;
    return pos + ':' + text.slice(end, next).trim();
  }).join('|');
  return { highlight, gap: signature ? gap : null, grammar: signature || null };
}

export function matchExact(text: string, word: string, tokens: CorpusToken[]): Match | null {
  const [highlight, duplicate] = matcher.matches(text, word, 'automatic');
  if (!highlight) return null;
  return gapAndGrammar(text, word, highlight, tokens, duplicate ? 2 : 1);
}

export function matchLemmas(text: string, word: string, tokens: CorpusToken[], query: SearchToken[]): Match | null {
  if (!query.length || /[^\p{L}\p{M}\p{N}\s]/u.test(word)) return null;
  const locations: ClozeGap[] = [];
  for (let index = 0; index + query.length <= tokens.length; index++) {
    const parts = tokens.slice(index, index + query.length);
    if (!parts.every(([lemma, pos, start, end], i) => {
      const request = query[i];
      if (request.lemma !== lemma || request.pos !== pos || end <= start) return false;
      const following = parts[i + 1];
      if (following && /[^\p{L}\p{M}\p{N}\s]/u.test(text.slice(end, following[2]))) return false;
      if (!request.particlesAfter.length) return true;
      const suffix = text.slice(end, following?.[2]).match(/^[\p{L}\p{M}\p{N}]+/u)?.[0] ?? '';
      return suffix.startsWith(request.particlesAfter.join(''));
    })) continue;
    locations.push({ start: Math.min(...parts.map((part) => part[2])), end: Math.max(...parts.map((part) => part[3])) });
  }
  return locations.length === 1 ? gapAndGrammar(text, word, locations[0], tokens, 1) : null;
}

export function locateKorean(word: string, text: string, query: Morpheme[], sentence: Morpheme[]) {
  const tokens = searchTokens(sentence);
  const terms = searchTokens(query);
  const match = matchLemmas(text, word, tokens.map(t => [t.lemma, t.pos, t.start, t.end]), terms);
  if (!match?.gap) return null;
  const { gap } = match;
  // Expanding a stem to its written form must not absorb a neighbouring lexical word.
  const inside = tokens.filter(token => token.start < gap.end && token.end > gap.start);
  if (inside.length !== terms.length || inside[0]?.start !== gap.start) return null;
  // Kiwi separates the past tense even when it shares a syllable with the stem (갔어요).
  const grammar = inside.map((term, index) => {
    const end = inside[index + 1]?.start ?? gap.end;
    const endings = sentence.filter(token => token.end > term.start && token.end <= end &&
      /^(EP|EF|EC|ETM|ETN|J.*)$/.test(token.tag));
    return term.pos + ':' + endings.map(token => token.form).join('');
  }).join('|');
  return { gap, grammar };
}
