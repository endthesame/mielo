import { z } from 'zod';
import { speechLanguage } from '../speech-language';

const digest = z.string().regex(/^[0-9a-f]{64}$/);
const bytes = z.int().positive().max(512 * 1024 * 1024);
const schema = z.object({
  url: z.url({ protocol: /^https$/ }), archiveSize: bytes, archiveHash: digest, size: bytes, hash: digest,
});

export function artifact(name: string, value?: string) {
  if (!value) return null;
  try {
    const data = schema.parse(JSON.parse(value));
    return { ...data, name, filename: name + '-' + data.hash };
  } catch { return null; }
}

export type Artifact = NonNullable<ReturnType<typeof artifact>>;
export const vad = artifact('vad', process.env.EXPO_PUBLIC_TINYASR_VAD);
export const packs = [
  { id: 'ko', languages: ['ko'], model: artifact('ko', process.env.EXPO_PUBLIC_TINYASR_KO) },
  { id: 'en-ru-uk', languages: ['en', 'ru', 'uk'], model: artifact('en-ru-uk', process.env.EXPO_PUBLIC_TINYASR_EN_RU_UK) },
];
export type Pack = typeof packs[number];
export function packFor(language: string) {
  return packs.find(pack => pack.languages.includes(speechLanguage(language)));
}
