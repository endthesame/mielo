import { compareKoreanPronunciation } from './korean-pronunciation';
import { createSpeechMatcher, normalizeSpeech, speechLanguage, speechParts } from './speech-language';

export type DiffSegment = { kind: 'extra' | 'missing'; start: number; end: number };
export type SpeechGrade = {
  verdict: 'exact' | 'close' | 'miss';
  transcript: string;
  diff: { heard: DiffSegment[]; expected: DiffSegment[] };
  score: number;
};

function exactMatch(heard: string, variants: readonly string[], language: string): boolean {
  const matches = createSpeechMatcher(heard, language);
  return variants.some((variant) => !matches(variant).next().done);
}

function normalizedTargets(targets: readonly (string | null)[], language: string): string[] {
  return targets.flatMap((target) => target ? [normalizeSpeech(target, language)].filter(Boolean) : []);
}

export function exactSpeechMatch(targets: readonly (string | null)[], tag: string) {
  const language = speechLanguage(tag);
  const variants = normalizedTargets(targets, language);
  return (text: string) => exactMatch(normalizeSpeech(text, language), variants, language);
}

function aligned(left: string[], right: string[]) {
  const width = right.length + 1;
  const dp = new Uint16Array((left.length + 1) * width);
  for (let i = 0; i <= left.length; i++) dp[i * width] = i;
  for (let j = 0; j <= right.length; j++) dp[j] = j;
  for (let i = 1; i <= left.length; i++) {
    for (let j = 1; j <= right.length; j++) {
      dp[i * width + j] = Math.min(dp[(i - 1) * width + j] + 1, dp[i * width + j - 1] + 1,
        dp[(i - 1) * width + j - 1] + Number(left[i - 1] !== right[j - 1]));
    }
  }
  return { dp, width, score: 1 - dp[dp.length - 1] / Math.max(1, left.length, right.length) };
}

function displayDiff(heard: string, expected: string, language: string): SpeechGrade['diff'] {
  function tokens(text: string) {
    return speechParts(text, language).slice(0, 80).flatMap(({ text: word, start }) =>
      normalizeSpeech(word, language).split(' ').filter(Boolean).map((value) => ({ value, start, end: start + word.length })));
  }
  const left = tokens(heard);
  const right = tokens(expected);
  const { dp, width } = aligned(left.map(({ value }) => value), right.map(({ value }) => value));
  let i = left.length;
  let j = right.length;
  const result: SpeechGrade['diff'] = { heard: [], expected: [] };
  function mark(segments: DiffSegment[], { start, end }: { start: number; end: number }, kind: DiffSegment['kind']) {
    // A normalization such as don't → do not can produce two tokens for the same word.
    if (segments.at(-1)?.start !== start) segments.push({ kind, start, end });
  }
  while (i || j) {
    if (i && j && left[i - 1].value === right[j - 1].value) {
      i--; j--;
    } else if (i && j && dp[i * width + j] === dp[(i - 1) * width + j - 1] + 1) {
      mark(result.heard, left[--i], 'extra');
      mark(result.expected, right[--j], 'missing');
    } else if (i && dp[i * width + j] === dp[(i - 1) * width + j] + 1) {
      mark(result.heard, left[--i], 'extra');
    } else {
      mark(result.expected, right[--j], 'missing');
    }
  }
  result.heard.reverse();
  result.expected.reverse();
  return result;
}

export function gradeSpeech(
  candidates: readonly string[], targets: readonly (string | null)[], tag: string,
  { allWordsRecognized = false } = {},
): SpeechGrade {
  const language = speechLanguage(tag);
  const transcript = candidates[0]?.trim() ?? '';
  const heard = normalizeSpeech(transcript, language);
  const variants = normalizedTargets(targets, language);
  const canonical = (value: string) => language === 'ko' ? value.replace(/ /gu, '') : value;
  if (allWordsRecognized || exactMatch(heard, variants, language)) return { verdict: 'exact', transcript, diff: { heard: [], expected: [] }, score: 1 };
  const lowerMatch = candidates.slice(1, 4).some((candidate) => exactMatch(normalizeSpeech(candidate, language), variants, language));
  const chars = (value: string) => Array.from(language === 'ko' ? canonical(value).normalize('NFD') : value).slice(0, 300);
  const units = (value: string, phrase: boolean) => phrase ? value.split(' ').filter(Boolean).slice(0, 80) : Array.from(value).slice(0, 300);
  let best = -1;
  let close = lowerMatch;
  for (const variant of variants) {
    const phrase = heard.includes(' ') || variant.includes(' ');
    const left = units(heard, phrase);
    const right = units(variant, phrase);
    const charScore = aligned(chars(heard), chars(variant)).score;
    const score = phrase ? 0.55 * aligned(left, right).score + 0.45 * charScore : charScore;
    const phonetic = language === 'ko' ? compareKoreanPronunciation(heard, variant) : null;
    best = Math.max(best, score, phonetic?.score ?? 0);
    close ||= score >= 0.72 || phonetic?.close === true;
  }
  return { transcript, diff: displayDiff(transcript, targets[0] ?? '', language), score: Math.max(0, best),
    verdict: heard && close ? 'close' : 'miss' };
}
