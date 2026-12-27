import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { appleTranslation } from './apple-translation';
import type { TranslationAvailability, TranslationPair } from './engine';

export function useTranslationAvailability({ source, target }: TranslationPair, enabled = true) {
  const [checked, setChecked] = useState<{ source: string; target: string; status: TranslationAvailability }>();
  const setAvailability = (status: TranslationAvailability) => setChecked({ source, target, status });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let version = 0;
    async function check() {
      const current = ++version;
      const status = await appleTranslation.availability({ source, target });
      if (active && current === version) setChecked({ source, target, status });
    }
    void check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { active = false; subscription.remove(); };
  }, [enabled, source, target]);

  const availability = enabled && checked?.source === source && checked.target === target ? checked.status : undefined;
  return { availability, setAvailability, available: availability === 'installed' || availability === 'downloadRequired' };
}
