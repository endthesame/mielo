export const intervals = [30, 60, 180, 1440] as const;
export type WidgetSettings = {
  deckId: string;
  minutes: typeof intervals[number];
  lock: boolean;
  translate: boolean;
  fitLock: boolean;
};
export const defaults: WidgetSettings = { deckId: '', minutes: 60, lock: false, translate: true, fitLock: true };

export function parseSettings(raw?: string): WidgetSettings {
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw);
    if (typeof data?.deckId === 'string' && intervals.includes(data.minutes)) {
      return { deckId: data.deckId, minutes: data.minutes, lock: data.lock === true, translate: data.translate === true, fitLock: data.fitLock !== false };
    }
  } catch { /* Invalid preferences must not enable private content. */ }
  return defaults;
}

export type WidgetWord = {
  id: string; text: string; translation: string;
  example?: string; meaning?: string; highlight?: string;
};
export type Snapshot = WidgetSettings & {
  name: string; paper: number; ink: number; glyph: string;
  reserve?: WidgetWord[];
  start: number; more: boolean; words: WidgetWord[];
};

// Keep the current word and the next switch time in sync with WidgetKit.
export function currentSlot(snapshot: Snapshot, now: number) {
  const interval = snapshot.minutes * 60;
  const slot = Math.max(0, Math.floor((now - snapshot.start) / interval));
  const index = snapshot.more ? Math.min(slot, snapshot.words.length - 1) : slot % snapshot.words.length;
  return { word: snapshot.words[index], start: snapshot.start + slot * interval };
}

export function rotationAnchor(previous: Snapshot | null, settings: WidgetSettings, now: number) {
  if (previous?.deckId !== settings.deckId || !previous.words.length) return { id: '', start: now };
  const { word, start } = currentSlot(previous, now);
  return { id: word.id, start: previous.minutes === settings.minutes && start <= now ? start : now };
}
