export const MAX_IMPORT_ROWS = 5000;
export type ImportRow = { line: number; text: string; translation: string; reading: string; meaningNote: string };

export function importWordKey(text: string): string {
  return text.trim().normalize('NFKC').toLowerCase();
}
