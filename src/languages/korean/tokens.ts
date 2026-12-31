export type Morpheme = { lemma: string; tag: string; start: number; end: number; form: string };
export type SearchToken = { lemma: string; pos: string; start: number; end: number; particlesAfter: string[] };
const lexical = new Set(['NNG', 'NNP', 'NNB', 'NP', 'NR', 'VV', 'VA', 'VX', 'VCP', 'VCN', 'MM', 'MAG', 'MAJ', 'IC']);
const predicate = /^(VV|VA|VX|VCP|VCN)$/u;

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

// Search tolerates omitted tokens. Feedback must account for the entire phrase,
// including repeated stems, negation, auxiliaries and internal case markers.
export function sameKoreanLexemes(expected: Morpheme[], actual: Morpheme[]) {
  function sequence(tokens: Morpheme[]) {
    const words = searchTokens(tokens);
    for (const token of tokens) {
      const tag = token.tag.split('-')[0];
      if (lexical.has(tag) || /^(EP|EF|EC|ETM|ETN)$/.test(tag)) continue;
      if (tag.startsWith('J') && words.some(word => word.end <= token.start)) continue;
      if (/^XS[VAN]$/.test(tag) && words.some(word => word.start < token.start && word.end >= token.end)) continue;
      return [];
    }
    return words;
  }
  const left = sequence(expected);
  const right = sequence(actual);
  return left.length > 0 && left.length === right.length && left.every((word, i) =>
    word.lemma === right[i].lemma && word.pos === right[i].pos &&
    (i === left.length - 1 || word.particlesAfter.join('') === right[i].particlesAfter.join('')));
}
