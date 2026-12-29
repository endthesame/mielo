import type { TranslationPair } from '../../translation/engine';
import type { CardDraft, DraftContent } from './draft';

// One editing session owns the debounce timers and the order of writes.
export function createDraftSession(
  pair: TranslationPair,
  initial: CardDraft | null,
  write: (draft: CardDraft | null) => Promise<void>,
) {
  let current = initial;
  let dirty = false;
  let writing: Promise<void> | undefined;
  let committing = false;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function clearTimers() {
    clearTimeout(idle);
    clearTimeout(deadline);
    idle = deadline = undefined;
  }

  async function flush(): Promise<void> {
    clearTimers();
    while (writing) await writing;
    if (!dirty || committing) return;
    const snapshot = current;
    writing = write(snapshot);
    try {
      await writing;
      if (current === snapshot) dirty = false;
    } finally {
      writing = undefined;
    }
  }

  // Keep failed writes dirty. Closing retries and surfaces persistent errors.
  function checkpoint() {
    void flush().catch(() => {});
  }

  function change(content: DraftContent) {
    if (committing || content.rows === current?.rows) return;
    if (!content.rows.length && !current) return;
    const immediate = content.source === 'manual'
      ? content.rows.some((row, i) => row.image && (current?.source !== 'manual' || current.rows[i]?.image !== row.image))
      : current?.rows.length !== content.rows.length || current?.rows[0]?.id !== content.rows[0]?.id;
    current = content.rows.length ? { ...content, pair } : null;
    dirty = true;
    if (immediate) return checkpoint();
    clearTimeout(idle);
    idle = setTimeout(checkpoint, 800);
    deadline ??= setTimeout(checkpoint, 5000);
  }

  // The repository commits the cards and remainder in the same transaction.
  async function commit<T>(remaining: DraftContent | null, save: (rest: CardDraft | null) => Promise<T>) {
    if (committing) throw new Error('Already saving cards');
    committing = true;
    clearTimers();
    try {
      await writing?.catch(() => {});
      const rest = remaining?.rows.length ? { ...remaining, pair } : null;
      const result = await save(rest);
      current = rest;
      dirty = false;
      return result;
    } finally {
      committing = false;
      if (dirty) checkpoint();
    }
  }

  async function close() {
    do {
      await flush();
    } while (dirty && !committing);
    clearTimers();
  }

  function abandon() {
    clearTimers();
    dirty = false;
  }

  return { initial, change, checkpoint, close, commit, abandon };
}

export type DraftSession = ReturnType<typeof createDraftSession>;
