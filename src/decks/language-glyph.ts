const languageGlyphs = new Map([
  ['ko', '한'],
  ['en', 'Aa'],
  ['ru', 'Я'],
  ['ja', 'あ'],
  ['zh', '文'],
  ['es', 'Ñ'],
  ['fr', 'É'],
  ['de', 'ß'],
  ['pt', 'Ã'],
  ['ar', 'ع'],
]);

const aliases = new Map([
  ['kor', 'ko'],
  ['eng', 'en'],
  ['rus', 'ru'],
  ['jpn', 'ja'],
  ['zho', 'zh'],
  ['chi', 'zh'],
  ['cmn', 'zh'],
  ['spa', 'es'],
  ['fra', 'fr'],
  ['fre', 'fr'],
  ['deu', 'de'],
  ['ger', 'de'],
  ['por', 'pt'],
  ['ara', 'ar'],
]);

export function languageGlyph(languageCode: string): string | undefined {
  const base = languageCode.trim().toLowerCase().split(/[-_]/, 1)[0];
  return languageGlyphs.get(aliases.get(base) ?? base);
}
