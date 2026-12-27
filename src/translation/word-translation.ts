import type { TranslationJob, TranslationUpdate } from './engine';

export function wordTranslationResult(job: TranslationJob | undefined, event: TranslationUpdate) {
  if (event.kind !== 'item' || job?.id !== event.jobId || job.items[0]?.id !== event.itemId) return undefined;
  return event.text.trim() || undefined;
}
