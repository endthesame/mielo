import { createGapMatcher, type ClozeGap } from '../cloze/cloze-gap';

type Morpheme = { lemma: string; tag: string; start: number; end: number; form: string };
export type CorpusToken = [lemma: string, pos: string, start: number, end: number];
export type SearchToken = { lemma: string; pos: string; start: number; end: number; particlesAfter: string[] };
export type Match = { highlight: ClozeGap; gap: ClozeGap | null; grammar: string | null };
const lexical = new Set(['NNG', 'NNP', 'NNB', 'NP', 'NR', 'VV', 'VA', 'VX', 'VCP', 'VCN', 'MM', 'MAG', 'MAJ', 'IC']);
const predicate = /^(VV|VA|VX|VCP|VCN)$/u;
const matcher = createGapMatcher('ko');

export const normalizeExample = (text: string) => text.normalize('NFC').trim().replace(/\s+/gu, ' ');
export const surfaceTerms = (text: string) => normalizeExample(text).match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

export function searchTokens(tokens: Morpheme[]) {
  const result: SearchToken[] = [];
  for (const token of tokens) {
    const pos = token.tag.split('-')[0];
    const previous = result.at(-1);
    // The core API returns derivational suffixes separately. Mirror JOIN_AFFIX for contiguous stems.
    if (previous && !previous.particlesAfter.length && previous.end === token.start && /^X(SV|SA|SN)$/u.test(pos)) {
      const stem = predicate.test(previous.pos) ? previous.lemma.slice(0, -1) : previous.lemma;
      previous.pos = pos === 'XSV' ? 'VV' : pos === 'XSA' ? 'VA' : 'NNG';
      previous.lemma = (stem + token.form + (pos === 'XSN' ? '' : '다')).normalize('NFC');
      previous.end = token.end;
    } else if (lexical.has(pos)) {
      result.push({ lemma: token.lemma.normalize('NFC'), pos, start: token.start, end: token.end, particlesAfter: [] });
    } else if (previous && pos.startsWith('J')) {
      previous.particlesAfter.push(token.form);
    }
  }
  return result;
}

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
