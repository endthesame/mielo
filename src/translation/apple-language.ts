const aliases: Record<string, string> = { kor: 'ko', rus: 'ru', eng: 'en' };

export function appleLanguage(code: string): string {
  const [language, ...subtags] = code.trim().toLowerCase().replaceAll('_', '-').split('-');
  return Intl.getCanonicalLocales([aliases[language] ?? language, ...subtags].join('-'))[0] ?? '';
}
