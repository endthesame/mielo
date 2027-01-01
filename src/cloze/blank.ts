import type { Blank, Example } from '../vocabulary/example';
import { checkExactBoundaries, createFormSession, supportsForms } from '../languages/word-forms';
import { createGapMatcher, splitGap, type ClozeGap } from './cloze-gap';

type Sentence = { text: string; corpus?: Example['corpus'] } & Partial<Blank>;
type Matcher = ReturnType<typeof createGapMatcher>;

export function resolveBlank(matcher: Matcher, example: Sentence, word: string) {
  if (example.gapMode === 'analyzed' && !example.gap) return null;
  if (example.gapMode === 'reading' || (example.corpus && !example.gap && !example.gapMode)) return null;
  return matcher.resolve(example.text.trim(), word, example.gap ?? null);
}

export function selectionGap(matcher: Matcher, text: string, word: string, selection: ClozeGap) {
  if (selection.start < 0 || selection.end <= selection.start || selection.start >= text.length) return null;
  const fragment = text.slice(selection.start, selection.end);
  const start = selection.start + fragment.length - fragment.trimStart().length;
  const end = start + fragment.trim().length;
  if (end <= start) return null;
  const exact = matcher.find(text, word, 'automatic');
  if (exact && (start > exact.start || end < exact.end)) return null;
  return matcher.resolve(text, word, { start, end });
}

export function suggestedBlank(language: string, word: string, text: string, focus: string): Blank {
  const matcher = createGapMatcher(language);
  const exact = matcher.find(text, word, 'automatic');
  if (exact) {
    const gap = matcher.resolve(text, word, exact);
    return checkExactBoundaries(language) ? { gap, gapMode: 'suggested' } : { gap };
  }
  if (!focus.trim()) return { gap: null };
  const candidate = matcher.find(text, focus, 'automatic');
  const gap = candidate && matcher.resolve(text, word, candidate);
  return gap ? { gap, gapMode: 'suggested' } : { gap: null };
}

export function canAnalyze(language: string, word: string, example: Sentence, matcher?: Matcher) {
  if (!supportsForms(language) || !word.trim() || !example.text.trim() ||
    word.length > 256 || example.text.length > 1024 || example.corpus && !example.gapMode) return false;
  if (example.gapMode === 'suggested') return true;
  return (!example.gapMode || example.gapMode === 'auto') && !example.gap &&
    (checkExactBoundaries(language) || !(matcher ?? createGapMatcher(language)).find(example.text.trim(), word, 'automatic'));
}

export async function analyzeBlank(session: ReturnType<typeof createFormSession>, language: string,
  word: string, example: Sentence): Promise<Blank | undefined> {
  const match = await session.locate(language, word.trim(), example.text.trim());
  if (match === undefined) return;
  if (example.gap && example.gapMode !== 'suggested') {
    // A user-selected range wins even when the analyzer would hide a different form.
    const same = match?.gap.start === example.gap.start && match.gap.end === example.gap.end;
    return { gapMode: 'analyzed', gap: example.gap, grammar: same ? match.grammar : null };
  }
  return { gapMode: 'analyzed', gap: match?.gap ?? null, grammar: match?.grammar ?? null };
}

export async function analyzeBatch(language: string, rows: { text: string; example?: Sentence }[], signal: AbortSignal) {
  if (!supportsForms(language)) return;
  const matcher = createGapMatcher(language);
  const session = createFormSession();
  try {
    for (const { text, example } of rows) {
      if (signal.aborted) break;
      if (!example || !canAnalyze(language, text, example, matcher)) continue;
      const result = await analyzeBlank(session, language, text, example);
      if (result === undefined) break;
      Object.assign(example, result);
    }
  } finally {
    session.dispose();
  }
}

export function relocateBlank(example: Sentence, text: string, word: string, language: string): Blank {
  if (example.gapMode === 'reading') return { gap: null, gapMode: 'reading' };
  if (example.gap) {
    const matcher = createGapMatcher(language);
    const { answer } = splitGap(example.text.trim(), example.gap);
    const whole = matcher.find(example.text.trim(), answer, 'automatic');
    const candidate = matcher.find(text, answer, whole ? 'automatic' : 'manual');
    const gap = candidate && selectionGap(matcher, text, word, candidate);
    if (gap) return { gap, gapMode: example.gapMode, grammar: example.grammar ?? example.corpus?.grammar };
  }
  return { gap: null, gapMode: 'auto', grammar: null };
}
