export const intervals = [30, 60, 180, 1440] as const;
export type WidgetFormat = 'wide' | 'square' | 'lockScreen';
export type DisplayOptions = { translate: boolean; fit: boolean };
export type WidgetSettings = {
  deckId: string;
  minutes: typeof intervals[number];
  lock: boolean;
  display: Record<WidgetFormat, DisplayOptions>;
};

export const defaults: WidgetSettings = {
  deckId: '', minutes: 60, lock: false,
  display: {
    wide: { translate: true, fit: false },
    square: { translate: true, fit: true },
    lockScreen: { translate: true, fit: true },
  },
};

function readOptions(value: Partial<DisplayOptions> | undefined, fallback: DisplayOptions): DisplayOptions {
  return {
    translate: typeof value?.translate === 'boolean' ? value.translate : fallback.translate,
    fit: typeof value?.fit === 'boolean' ? value.fit : fallback.fit,
  };
}

export function parseSettings(raw?: string): WidgetSettings {
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw);
    if (typeof data?.deckId === 'string' && intervals.includes(data.minutes)) {
      // The first version stored only the Lock Screen options at the top level.
      return {
        deckId: data.deckId, minutes: data.minutes, lock: data.lock === true,
        display: {
          wide: readOptions(data.display?.wide, defaults.display.wide),
          square: readOptions(data.display?.square, defaults.display.square),
          lockScreen: readOptions(data.display?.lockScreen, {
            translate: data.translate === true, fit: data.fitLock !== false,
          }),
        },
      };
    }
  } catch { /* Invalid preferences must not enable private content. */ }
  return defaults;
}

export function reserveModes({ display, lock }: WidgetSettings) {
  const active = [display.wide, display.square];
  if (lock) active.push(display.lockScreen);
  return new Set(active.filter(option => option.fit).map(option => option.translate));
}

export type WidgetWord = {
  id: string; text: string; translation: string;
  example?: string; meaning?: string; highlight?: string;
  clippedText?: boolean; clippedTranslation?: boolean;
};

// SQLite reads one extra Unicode code point to detect incomplete fields.
export function boundedWord(word: WidgetWord): WidgetWord {
  const text = Array.from(word.text);
  const translation = Array.from(word.translation);
  return {
    ...word,
    ...(text.length > 160 && { text: text.slice(0, 160).join('') + '…', clippedText: true }),
    ...(translation.length > 160 && { translation: translation.slice(0, 160).join('') + '…', clippedTranslation: true }),
  };
}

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
