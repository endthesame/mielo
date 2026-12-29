import { z } from 'zod';
import type { TranslationPair } from '../translation/engine';
import { exampleFormat, exampleInstruction, exampleResult } from './examples';
import { content, task } from './tasks';
import { AiError } from './providers';
import { importWordKey } from '../vocabulary/import/import-row';

export type Generation = {
  topic: string; count: number; level: string; selection: string; examples: boolean; hint: string;
};
export const MAX_GENERATED_CARDS = 100;

function batchSize(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= MAX_GENERATED_CARDS ? parsed : fallback;
}

const withExamples = batchSize(process.env.EXPO_PUBLIC_AI_BATCH_SIZE_WITH_EXAMPLES, 50);
const withoutExamples = batchSize(process.env.EXPO_PUBLIC_AI_BATCH_SIZE_WITHOUT_EXAMPLES, 100);

export function vocabularyBatchSize(examples: boolean) {
  return examples ? withExamples : withoutExamples;
}

// Only model output belongs in the next prompt. Keep deck content and manual edits local.
export function recentSuggestions(previous: readonly string[], received: readonly string[]) {
  const terms = new Map<string, string>();
  let budget = 12000;
  for (const text of [...previous, ...received].reverse()) {
    const key = importWordKey(text);
    if (terms.has(key)) continue;
    const cost = JSON.stringify(text).length + 1;
    if (cost > budget) continue;
    terms.set(key, text);
    budget -= cost;
    if (terms.size === 300) break;
  }
  return [...terms.values()].reverse();
}

const fields = { text: z.string(), translation: z.string() };
const pairResult = z.object({ text: content, translation: content, example: z.unknown().optional() });
export function vocabularyTask(pair: TranslationPair, options: Generation, count: number, excludedTerms: string[]) {
  const format = options.examples ? z.object({ ...fields, example: exampleFormat }) : z.object(fields);
  return task('Build a useful vocabulary set for topic. If it explicitly asks for another study language, return status language_conflict and no items. Otherwise return status ok. Produce up to count distinct entries matching level and selection. Prefer common dictionary forms and natural expressions. Skip every entry in excludedTerms and its spelling variants. When common terms are excluded, explore other useful subtopics at the requested level. Do not invent frequency rankings. Provide one concise translation per entry.' +
    (options.examples ? ' ' + exampleInstruction : ''),
    { ...pair, ...options, count, excludedTerms },
    z.object({ status: z.enum(['ok', 'language_conflict']), items: z.array(format) }));
}

export function parseVocabulary(output: unknown, count: number, examples: boolean, existing: Set<string>) {
  const result = z.object({ status: z.enum(['ok', 'language_conflict']), items: z.array(z.unknown()).max(MAX_GENERATED_CARDS) }).safeParse(output);
  if (!result.success) throw new AiError('Could not read the AI response. Try again.');
  if (result.data.status === 'language_conflict') throw new AiError('Check the study language in your prompt.');
  const rows = [];
  const terms: string[] = [];
  let duplicates = 0;
  const seen = new Set(existing);
  for (const raw of result.data.items) {
    const item = pairResult.safeParse(raw).data;
    if (!item || !/[\p{L}\p{N}]/u.test(item.text)) continue;
    const key = importWordKey(item.text);
    terms.push(item.text);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    const example = examples ? exampleResult.safeParse(item.example).data : undefined;
    rows.push({ text: item.text, translation: item.translation, example: example && {
      text: example.sentence, translation: example.translation,
    } });
    if (rows.length >= count) break;
  }
  return { rows, terms, duplicates };
}
