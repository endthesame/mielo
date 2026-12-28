import { z } from 'zod';
import type { TranslationPair } from '../translation/engine';
import { AiError } from './providers';
import { content, task } from './tasks';

const row = z.object({ text: z.string(), translation: z.string(), lineId: z.string(), review: z.boolean() });
const envelope = z.object({ items: z.array(row), hasMore: z.boolean() });
const resultRow = row.extend({ text: content, translation: z.string().max(500) });
export function extractionTask(pair: TranslationPair, lines: string[], image: string | undefined, selection: string, translate: boolean, hint: string) {
  return task('Extract up to 30 clearly visible contiguous vocabulary entries in source language. Respect selection, reading order and columns. Skip headings, page numbers and instructions. Do not invent missing text. Use exact source text. For OCR copy lineId, for images set lineId to an empty string. If translate is true prefer a clearly paired printed target translation, otherwise supply one when confident. Leave translation empty if unsure or disabled. Mark uncertain pairings review=true. Set hasMore when entries remain.',
    { ...pair, selection, translate, hint, lines: lines.map((text, index) => ({ id: String(index), text })) }, envelope, image);
}
const normalize = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ').trim();

export function readExtraction(output: unknown, lines: string[], translate: boolean) {
  const result = envelope.extend({ items: z.array(z.unknown()).max(100) }).safeParse(output);
  if (!result.success) throw new AiError('Could not read the AI response. Try again.');
  const rows = [];
  for (const raw of result.data.items) {
    const item = resultRow.safeParse(raw).data;
    if (!item || !/[\p{L}\p{N}]/u.test(item.text)) continue;
    const source = lines[Number(item.lineId)];
    if (lines.length && (!/^\d+$/.test(item.lineId) || !source || !normalize(source).includes(normalize(item.text)))) continue;
    rows.push({ id: rows.length, text: normalize(item.text), source: source ?? '', selected: !item.review,
      uncertain: item.review, translation: translate ? content.safeParse(item.translation).data ?? '' : '' });
    if (rows.length === 30) break;
  }
  if (!rows.length) throw new AiError('No suggestions. Try another request.');
  return { rows, hasMore: result.data.hasMore || result.data.items.length > 30 };
}
