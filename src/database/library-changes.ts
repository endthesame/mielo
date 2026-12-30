// Notify once per committed operation, including bulk imports.
const listeners = new Set<(deckId?: string) => void>();

export function subscribeLibrary(listener: (deckId?: string) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function libraryChanged(deckId?: string) {
  for (const listener of listeners) listener(deckId);
}
