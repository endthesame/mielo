import { useEffect, useSyncExternalStore } from 'react';
import { randomUUID } from 'expo-crypto';
import { z } from 'zod';
import { getDatabase } from '../database/database';
import { AiError, endpoint, settings, type Settings } from './providers';

const profileSchema = settings.extend({ id: z.uuid(), verified: z.boolean() });
export type Profile = z.infer<typeof profileSchema>;
const listeners = new Set<() => void>();
let current: Profile | null | undefined;
let queue = Promise.resolve();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
function publish(profile: Profile | null) {
  current = profile;
  for (const listener of listeners) listener();
}
function serialized(work: () => Promise<void>) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}

// Resolve lazily so older native builds can still open decks and study.
function secureStore() {
  return require('expo-secure-store') as typeof import('expo-secure-store');
}

const secretName = (id: string) => 'mielo.ai.' + id;
async function cleanup() {
  const db = await getDatabase();
  const pending = await db.getAllAsync<{key: string}>("SELECT key FROM settings WHERE key GLOB 'ai.cleanup.*'");
  for (const { key } of pending) {
    const id = key.slice('ai.cleanup.'.length);
    if (!z.uuid().safeParse(id).success || id === current?.id) continue;
    const store = secureStore();
    await store.deleteItemAsync(secretName(id));
    await db.runAsync('DELETE FROM settings WHERE key = ?', key);
  }
}

export function useConnection() {
  const profile = useSyncExternalStore(subscribe, () => current);
  useEffect(() => {
    if (current !== undefined) return;
    void serialized(async () => {
      if (current !== undefined) return;
      const db = await getDatabase();
      const entry = await db.getFirstAsync<{value: string}>("SELECT value FROM settings WHERE key = 'ai.profile'");
      const saved = entry ? profileSchema.parse(JSON.parse(entry.value)) : null;
      if (saved) endpoint(saved);
      publish(saved);
      await cleanup();
    }).catch(() => { if (current === undefined) publish(null); });
  }, []);
  return profile;
}

export function useAi() {
  const profile = useConnection();
  return profile?.enabled ? profile : null;
}

export async function getKey(config: Settings, entered = '') {
  const url = endpoint(config);
  if (!settings.safeParse(config).success) throw new AiError('Check the model and its capabilities.');
  if (entered.trim()) {
    if (!/^[!-~]{1,1200}$/.test(entered.trim())) throw new AiError('Check your API key and model access.');
    return entered.trim();
  }
  const saved = current;
  if (saved && saved.provider === config.provider && url === endpoint(saved)) {
    const store = secureStore();
    const value = await store.getItemAsync(secretName(saved.id));
    if (value) {
      const secret = JSON.parse(value);
      if (secret.url === url && secret.provider === config.provider && typeof secret.key === 'string') return secret.key as string;
    }
  }
  throw new AiError('Enter your API key again.');
}

export function isCurrent(profile: Profile) {
  return current === profile && profile.enabled;
}

export function saveConnection(config: Settings | null, entered = '', verified = false) {
  return serialized(async () => {
    try {
      await replaceProfile(config, entered, verified);
    } catch (reason) {
      await cleanup().catch(() => {});
      throw reason;
    }
    try { await cleanup(); }
    catch { throw new AiError('Key cleanup is pending. Reopen the app to retry.'); }
  });
}

async function replaceProfile(config: Settings | null, entered: string, verified: boolean) {
  const db = await getDatabase();
  const old = current;
  let next: Profile | null = null;
  if (config) {
    const url = endpoint(config);
    const key = await getKey(config, entered);
    const id = randomUUID();
    next = profileSchema.parse({ ...config, id, verified });
    const store = secureStore();
    // Record the new secret before writing it so even an interrupted swap is recoverable.
    await db.runAsync("INSERT INTO settings (key, value) VALUES (?, '1')", 'ai.cleanup.' + id);
    await store.setItemAsync(secretName(id), JSON.stringify({ key, url, provider: config.provider }),
      { keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  }
  await db.withExclusiveTransactionAsync(async tx => {
    if (old) await tx.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES (?, '1')", 'ai.cleanup.' + old.id);
    if (next) {
      await tx.runAsync("INSERT OR REPLACE INTO settings (key, value) VALUES ('ai.profile', ?)", JSON.stringify(next));
      await tx.runAsync('DELETE FROM settings WHERE key = ?', 'ai.cleanup.' + next.id);
    } else await tx.runAsync("DELETE FROM settings WHERE key = 'ai.profile'");
  });
  publish(next);
}
