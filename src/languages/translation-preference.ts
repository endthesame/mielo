import { languageName } from './languages';
import type { InterfaceLanguage } from '../i18n/messages';

export function canonicalLanguageTag(value: string): string | null {
  try {
    return Intl.getCanonicalLocales(value.trim().replaceAll('_', '-'))[0] ?? null;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export function resolveTranslationLanguage(preference: string, deviceTag?: string): string | null {
  if (preference !== 'system') return canonicalLanguageTag(preference);
  const tag = deviceTag ? canonicalLanguageTag(deviceTag) : null;
  if (!tag) return null;
  const [language, ...variants] = tag.split('-');
  const script = variants.find(part => /^[A-Z][a-z]{3}$/.test(part));
  if (script) return `${language}-${script}`;
  // The Chinese region can distinguish the writing system when the tag omits the script.
  return language === 'zh' ? tag : language;
}

export function translationLanguageName(code: string, locale: InterfaceLanguage): string {
  const tag = canonicalLanguageTag(code) ?? code;
  const name = languageName(tag, locale);
  if (name !== tag || !canonicalLanguageTag(tag) || typeof Intl.DisplayNames !== 'function') return name;
  return new Intl.DisplayNames(locale, { type: 'language' }).of(tag) ?? code;
}
