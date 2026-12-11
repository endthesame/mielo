import { useMemo, useSyncExternalStore } from 'react';
import { getLanguage, subscribeLanguage, translate, type Message } from './messages';

export function useInterfaceLanguage() {
  return useSyncExternalStore(subscribeLanguage, getLanguage, getLanguage);
}

export function useTranslation() {
  const language = useInterfaceLanguage();
  return useMemo(() => (message: Message, params?: Record<string, string | number>) =>
    translate(language, message, params), [language]);
}
