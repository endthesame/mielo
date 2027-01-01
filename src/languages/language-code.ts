export function languageCode(language: string) {
  const code = language.split(/[-_]/, 1)[0].toLowerCase();
  return code === 'kor' ? 'ko' : code === 'jpn' ? 'ja' : code;
}
