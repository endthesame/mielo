import ko from './ko.json';
import ru from './ru.json';

export type Message = keyof typeof ru;
type Catalog = Record<Message, string>;

// English source messages are also the fallback when the device language is unsupported.
export const interfaceLanguages = {
  en: { name: 'English', messages: null },
  ru: { name: 'Русский', messages: ru },
  ko: { name: '한국어', messages: ko },
} satisfies Record<string, { name: string; messages: Catalog | null }>;

export type InterfaceLanguage = keyof typeof interfaceLanguages;
export type LanguagePreference = 'system' | InterfaceLanguage;

export function isInterfaceLanguage(value: string): value is InterfaceLanguage {
  return Object.prototype.hasOwnProperty.call(interfaceLanguages, value);
}

export function parsePreference(value: unknown): LanguagePreference {
  return typeof value === 'string' && isInterfaceLanguage(value) ? value : 'system';
}

export function deviceLanguage(tags: readonly string[]): InterfaceLanguage {
  for (const tag of tags) {
    const language = tag.split(/[-_]/, 1)[0].toLowerCase();
    if (isInterfaceLanguage(language)) return language;
  }
  return 'en';
}

type Params = Record<string, string | number>;
export function translate(locale: InterfaceLanguage, message: Message, params?: Params): string {
  const template = interfaceLanguages[locale].messages?.[message] ?? message;
  return params ? template.replace(/\{(\w+)\}/g, (token, key: string) => String(params[key] ?? token)) : template;
}

let preference: LanguagePreference = 'system';
let systemLanguage: InterfaceLanguage = 'en';
const listeners = new Set<() => void>();

export const getLanguagePreference = () => preference;
export const getLanguage = () => preference === 'system' ? systemLanguage : preference;

export function updateLanguage(nextPreference: LanguagePreference, nextSystem = systemLanguage) {
  if (preference === nextPreference && systemLanguage === nextSystem) return;
  preference = nextPreference;
  systemLanguage = nextSystem;
  for (const notify of listeners) notify();
}

export function subscribeLanguage(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

// Used by services reporting progress or validation errors outside React.
export const t = (message: Message, params?: Params) => translate(getLanguage(), message, params);
