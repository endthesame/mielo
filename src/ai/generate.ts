import { z } from 'zod';
import type { TranslationPair } from '../translation/engine';
import { analyzeBatch } from '../cloze/blank';
import { draftExample, exampleFormat, exampleInstruction, exampleResult } from './examples';
import { content, task } from './tasks';
import { AiError, AiBatchError, type Task } from './providers';
import { importWordKey, pairKey, type WordPair } from '../vocabulary/import/import-row';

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

export function parseVocabulary(output: unknown, count: number, examples: boolean, existing: Set<string>, language = 'en') {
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
    const key = pairKey(item);
    terms.push(item.text);
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    const example = examples ? exampleResult.safeParse(item.example).data : undefined;
    rows.push({ text: item.text, translation: item.translation, example: example && draftExample(language, item.text, example) });
    if (rows.length >= count) break;
  }
  return { rows, terms, duplicates };
}

export type GenerationResult = {
  plan: Generation;
  terms: string[];
  missing: number;
  duplicates: number;
};

type GenerationRun = {
  pair: TranslationPair;
  plan: Generation;
  amount: number;
  size: number;
  terms: string[];
  existing: readonly WordPair[];
  signal: AbortSignal;
  send: (task: Task) => Promise<unknown>;
  onBatch: (progress: GenerationResult, rows: ReturnType<typeof parseVocabulary>['rows'], completed: number) => void;
  onRetrySize: (size: number) => void;
};

// Run only the requests the user approved. Publish each completed batch before starting the next.
export async function generateVocabulary(run: GenerationRun) {
  const { pair, plan, amount, size, signal } = run;
  const seen = new Set(run.existing.map(pairKey));
  let terms = run.terms;
  let missing = amount;
  let duplicates = 0;
  for (let offset = 0; offset < amount && !signal.aborted; offset += size) {
    const count = Math.min(amount - offset, size);
    let output: unknown;
    try {
      output = await run.send(vocabularyTask(pair, plan, count, terms));
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof AiBatchError && count > 1) run.onRetrySize(Math.ceil(count / 2));
      throw error;
    }
    if (signal.aborted) return;
    const batch = parseVocabulary(output, count, plan.examples, seen, pair.source);
    await analyzeBatch(pair.source, batch.rows, signal);
    if (signal.aborted) return;
    for (const row of batch.rows) seen.add(pairKey(row));
    terms = recentSuggestions(terms, batch.terms);
    duplicates += batch.duplicates;
    missing -= batch.rows.length;
    run.onBatch({ plan, terms, duplicates, missing }, batch.rows, offset + count);
  }
  if (!signal.aborted && missing === amount && !duplicates) throw new AiError('No suggestions. Try another request.');
}
