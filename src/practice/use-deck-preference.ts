import { useTranslation } from '../i18n/use-translation';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { Message } from '../i18n/messages';

export function useDeckPreference<T extends string>(deckId: string, preference: {
  read: (id: string) => Promise<T>; write: (id: string, mode: T) => Promise<void>;
}, fallback: T, loadError: Message, saveError: Message) {
  const t = useTranslation();
  const [mode, setMode] = useState<T>(fallback);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const writePending = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    preference.read(deckId).then((value) => {
      if (active) setMode(value);
    }).catch((err) => {
      console.error('Failed to load practice preference:', err);
      if (active) setError(t(loadError));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [deckId, preference, t, loadError]));

  async function change(value: T) {
    if (writePending.current || value === mode) return;
    writePending.current = true;
    setSaving(true);
    setError(null);
    try {
      await preference.write(deckId, value);
      setMode(value);
    } catch (err) {
      console.error('Failed to save practice preference:', err);
      setError(t(saveError));
    } finally {
      writePending.current = false;
      setSaving(false);
    }
  }

  return { mode, change, error, busy: loading || saving };
}
