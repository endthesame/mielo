import { requireOptionalNativeModule } from 'expo';
import { AppState } from 'react-native';
import { deckRepository } from '../database/deck-repository';
import { subscribeLibrary } from '../database/library-changes';
import { readWidgets, widgetWords } from '../database/widget-repository';
import { deckPaper } from '../decks/deck-palette';
import { languageGlyph } from '../decks/language-glyph';
import { parseSettings, rotationAnchor, type Snapshot } from './rotation';

const native = process.env.EXPO_OS === 'ios' ? requireOptionalNativeModule<{
  get(key: string, group: string): string | null;
  setString(key: string, value: string, group: string): void;
  remove(key: string, group: string): void;
  reloadWidget(name: string): void;
}>('ExtensionStorage') : null;
export const widgetsAvailable = !!native;
const group = 'group.com.mielo.vocabulary';
const key = 'words.v1';

function publish(value: Snapshot | null) {
  if (!native) return;
  const serialized = value && JSON.stringify(value);
  if (native.get(key, group) === serialized) return;
  if (serialized) native.setString(key, serialized, group);
  else native.remove(key, group);
  native.reloadWidget('MieloWords');
}

function previousSnapshot(): Snapshot | null {
  const raw = native?.get(key, group);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value?.words) && Number.isFinite(value.start) && value.minutes > 0
      ? { ...value, ...parseSettings(raw) } : null;
  } catch { return null; }
}

let revision = 0;
let source: string | undefined;

export async function refreshWidgets(): Promise<Snapshot | null> {
  if (!native) return null;
  const request = ++revision;
  const settings = await readWidgets();
  if (request !== revision) return null;
  source = settings.deckId;
  const previous = previousSnapshot();
  if (!source || previous && (previous.deckId !== source || previous.lock && !settings.lock ||
      previous.display.lockScreen.translate && !settings.display.lockScreen.translate)) publish(null);
  if (!source) return null;

  const anchor = rotationAnchor(previous, settings, Math.floor(Date.now() / 1000));
  const [deck, { words, more, reserve }] = await Promise.all([deckRepository.getById(source), widgetWords(source, anchor.id, settings)]);
  if (request !== revision) return null;
  if (!deck || !words.length) {
    publish(null);
    return null;
  }
  const palette = deckPaper(deck.id, deck.color);
  const snapshot = {
    ...settings, name: deck.name.slice(0, 100), glyph: languageGlyph(deck.targetLanguage) ?? '',
    paper: parseInt(palette.paper.slice(1), 16), ink: parseInt(palette.ink.slice(1), 16),
    start: anchor.start, words, more, reserve,
  };
  publish(snapshot);
  return snapshot;
}

export function observeWidgets() {
  if (!native) return;
  const refresh = () => { void refreshWidgets().catch(() => console.warn('Widget refresh failed')); };
  refresh();
  const unsubscribe = subscribeLibrary(deck => {
    if (source === undefined || source && (!deck || deck === source)) refresh();
  });
  const state = AppState.addEventListener('change', next => { if (next === 'active') refresh(); });
  return () => { unsubscribe(); state.remove(); };
}
