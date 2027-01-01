import type { IpadicToken } from 'lindera-expo';
import { createGapMatcher } from '../../cloze/cloze-gap';
import type { SentenceMatch } from '../word-forms';

type Token = Pick<IpadicToken, 'surface' | 'start' | 'end' | 'pos' | 'pos1' | 'baseForm' | 'isUnknown'>;
const matcher = createGapMatcher('ja');
const inflects = (token: Token) => token.pos === '動詞' || token.pos === '形容詞';
const auxiliaryVerbs = new Set(['れる', 'られる', 'せる', 'させる']);
const auxiliaries = new Set(['ます', 'た', 'だ', 'ない', 'ぬ', 'ん', 'です', 'たい', 'う', 'よう']);

function sameToken(a: Token, b: Token) {
  if (a.surface === b.surface) return true;
  return !a.isUnknown && !b.isUnknown && inflects(a) && a.pos === b.pos &&
    !!a.baseForm && a.baseForm === b.baseForm;
}

// IPADIC splits 食べられます and 読んでいます into several tokens.
// Include inflection, leaving independent requests such as ください visible.
function endOfForm(tokens: readonly Token[], last: number) {
  if (!inflects(tokens[last])) return last;
  let end = last;
  let connector = false;
  while (end + 1 < tokens.length) {
    const next = tokens[end + 1];
    if (next.start !== tokens[end].end) break;
    const base = next.baseForm ?? next.surface;
    if (next.pos === '助詞' && (next.surface === 'て' || next.surface === 'で')) {
      connector = true;
    } else if ((next.pos === '助動詞' && auxiliaries.has(base)) ||
      (next.pos === '動詞' && (auxiliaryVerbs.has(base) || (connector && ['いる', 'おる'].includes(base)))) ||
      (next.pos === '形容詞' && base === 'ない' && tokens[end].pos === '形容詞')) {
      connector = false;
    } else break;
    end++;
  }
  return end;
}

function contiguous(tokens: readonly Token[]) {
  return tokens.every((token, i) => !i || tokens[i - 1].end === token.start);
}

// Only strip a terminal inflection. Keep the particles and word order of a phrase.
function lexicalPart(tokens: readonly Token[]) {
  for (let i = 0; i < tokens.length; i++) {
    if (inflects(tokens[i]) && endOfForm(tokens, i) === tokens.length - 1) return tokens.slice(0, i + 1);
  }
  return tokens;
}

export function sameJapaneseLexemes(expected: readonly Token[], actual: readonly Token[]) {
  if (!contiguous(expected) || !contiguous(actual)) return false;
  const left = lexicalPart(expected);
  const right = lexicalPart(actual);
  return left.length === right.length && left.some(inflects) &&
    left.every((token, i) => sameToken(token, right[i]));
}

export function locateJapanese(word: string, text: string, query: readonly Token[],
  sentence: readonly Token[]): SentenceMatch | null {
  if (!query.length || !contiguous(query) || query.map(t => t.surface).join('') !== word) return null;
  let found: SentenceMatch | null = null;
  for (let i = 0; i + query.length <= sentence.length; i++) {
    if (!query.every((token, j) => sameToken(token, sentence[i + j]) &&
      (!j || sentence[i + j - 1].end === sentence[i + j].start))) continue;
    const last = i + query.length - 1;
    const end = endOfForm(sentence, last);
    const before = sentence[i - 1];
    const after = sentence[end + 1];
    // Avoid carving out a noun from a compound or a stem from a nominalization.
    if (before?.end === sentence[i].start && sentence[i].pos === '名詞' &&
        ((before.pos === '名詞' && before.pos1 !== '副詞可能') || before.pos === '接頭詞')) continue;
    if (after?.start === sentence[end].end &&
        (after.pos1 === '接尾' || (after.pos === '名詞' && sentence[end].pos === '名詞') ||
        (sentence[end].pos === '形容詞' && ['さ', 'み'].includes(after.surface)))) continue;
    if (found) return null;
    const gap = matcher.resolve(text, word, { start: sentence[i].start, end: sentence[end].end });
    if (!gap) return null;
    found = { gap, grammar: null };
  }
  return found;
}
