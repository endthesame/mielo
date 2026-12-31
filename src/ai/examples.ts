import { suggestedBlank } from '../cloze/blank';
import { z } from 'zod';
import type { TranslationPair } from '../translation/engine';
import { content, task } from './tasks';

export type ExampleInput = { id: string; text: string; translation: string };
export const exampleFormat = z.object({ sentence: z.string(), translation: z.string(), focus: z.string() });
export const exampleResult = exampleFormat.extend({ sentence: content, translation: content, focus: z.string().catch('') });

export function draftExample(language: string, word: string, example: z.infer<typeof exampleResult>) {
  const text = example.sentence.trim();
  return { text, translation: example.translation, ai: true, ...suggestedBlank(language, word, text, example.focus) };
}
export const exampleInstruction = 'Write one short natural sentence per item using its intended meaning. Match level and register. Use the exact expression once if natural, keeping correct grammar. Return its actual surface form as focus or an empty string if ambiguous. Translate the sentence faithfully. No blanks or markup.';

export function exampleTask(pair: TranslationPair, items: ExampleInput[], hint: string, level: string, register: string) {
  return task(exampleInstruction + ' Copy each item id once.', { ...pair, items, hint, level, register },
    z.object({ items: z.array(exampleFormat.extend({ id: z.string() })) }));
}
export const identifiedExample = exampleResult.extend({ id: z.string() });
