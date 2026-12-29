import type { Pack } from '../speech/tinyasr/models';
import type { packInfo } from '../speech/tinyasr/storage';

type Item = { pack: Pack; info: ReturnType<typeof packInfo> };
export type LanguageOption = { code: string; pack: Pack; bytes: number };

export function languageOptions(items: Item[]) {
  // A language can be available through more than one multilingual model.
  const covered = new Set(items.filter(item => item.info.ready).flatMap(item => item.pack.languages));
  const options: LanguageOption[] = [];
  for (const { pack, info } of items) {
    if (!info.download) continue;
    for (const code of pack.languages) {
      if (covered.has(code)) continue;
      covered.add(code);
      options.push({ code, pack, bytes: info.download });
    }
  }
  return options;
}
