import type { Example } from '../vocabulary/example';

export function initialExample(items: readonly Example[], previousId?: string) {
  if (!items.length) return null;
  const saved = items.findIndex(item => item.id === previousId);
  return saved >= 0 ? saved : Math.floor(Math.random() * items.length);
}
