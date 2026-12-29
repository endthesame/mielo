import { useCallback, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { localDay } from './study-load';
import { readQueue } from './review-repository';

type Timed = { nextAt: string | null };

export function useStudyLoad<T extends Timed>(load: (now: Date) => Promise<T>, enabled = true) {
  const [snapshot, setSnapshot] = useState<{ load: typeof load; value: T | null }>();
  const [attempt, setAttempt] = useState(0);
  useFocusEffect(useCallback(() => {
    if (!enabled) {
      setSnapshot(undefined);
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    function stop() {
      generation++;
      clearTimeout(timer);
    }
    async function refresh() {
      stop();
      const request = generation;
      const now = new Date();
      try {
        const value = await load(now);
        if (generation !== request) return;
        setSnapshot({ load, value });
        const midnight = Date.parse(localDay(now)[1]);
        const next = value.nextAt ? Math.min(midnight, Date.parse(value.nextAt)) : midnight;
        timer = setTimeout(refresh, Math.max(50, (Number.isFinite(next) ? next : midnight) - Date.now()));
      } catch (error) {
        if (generation !== request) return;
        console.warn('Could not load study counts', error);
        setSnapshot({ load, value: null });
      }
    }
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
      else stop();
    });
    if (AppState.currentState !== 'background') void refresh();
    return () => { stop(); listener.remove(); };
  }, [enabled, load, attempt]));
  return { data: enabled && snapshot?.load === load ? snapshot.value : undefined,
    retry: () => setAttempt(n => n + 1) };
}

export function useQueue(ids: readonly string[], enabled = true) {
  return useStudyLoad(useCallback(async (now: Date) => {
    const queue = await readQueue(ids, now);
    return { ...queue, nextAt: queue.counts.nextAt };
  }, [ids]), enabled);
}
