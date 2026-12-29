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
  { id: 'ja', languages: ['ja'], model: artifact('ja', process.env.EXPO_PUBLIC_TINYASR_JA) },
  { id: 'zh', languages: ['zh'], model: artifact('zh', process.env.EXPO_PUBLIC_TINYASR_ZH) },
  { id: 'en-es-it-pt', languages: ['en', 'es', 'it', 'pt'], model: artifact('en-es-it-pt', process.env.EXPO_PUBLIC_TINYASR_EN_ES_IT_PT) },
  { id: 'fr-de', languages: ['fr', 'de'], model: artifact('fr-de', process.env.EXPO_PUBLIC_TINYASR_FR_DE) },
  { id: 'ar', languages: ['ar'], model: artifact('ar', process.env.EXPO_PUBLIC_TINYASR_AR) },
];
export type Pack = typeof packs[number];
export const tinyLanguages = [...new Set(packs.flatMap(pack => pack.languages))];

export function packFor(language: string, ready?: (pack: Pack) => boolean, loaded?: Pack) {
  const code = speechLanguage(language);
  if (loaded?.languages.includes(code)) return loaded;
  const candidates = packs.filter(pack => pack.languages.includes(code));
  // English belongs to two packs. Prefer one already on disk.
  if (candidates.length < 2) return candidates[0];
  return (ready && candidates.find(ready)) ?? candidates.find(pack => pack.model) ?? candidates[0];
}

export function recognitionCode(language: string) {
  const code = speechLanguage(language);
  if (code !== 'zh') return code;
  // The Chinese model exposes script codes only. An explicit script wins over the region.
  const tags = language.toLowerCase().split(/[-_]/u);
  const traditional = tags.includes('hant') || (!tags.includes('hans') && tags.some(tag => ['tw', 'hk', 'mo'].includes(tag)));
  return traditional ? 'zh-Hant' : 'zh-Hans';
}
