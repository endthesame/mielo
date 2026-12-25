import { translate, type InterfaceLanguage, type Message } from '../i18n/messages';

export function formatReviewInterval(due: Date, now: Date, locale: InterfaceLanguage) {
  const minutes = Math.max(1, Math.round((due.getTime() - now.getTime()) / 60_000));
  const unit: Message = minutes < 60 ? "{value} min" : minutes < 1440 ? "{value} h" : "{value} d";
  const value = unit === "{value} min" ? minutes : Math.round(minutes / (unit === "{value} h" ? 60 : 1440));
  return translate(locale, unit, { value: value.toLocaleString(locale) });
}
