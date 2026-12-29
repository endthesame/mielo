export const dailyLimits = [0, 5, 10, 20, 50, 'unlimited'] as const;
export type DailyLimit = typeof dailyLimits[number];
export type DailyBudget = { limit: DailyLimit; used: number };
export type QueueCounts = { due: number; fresh: number; unseen: number; nextAt: string | null; invalid: number };
export type ReviewStart = 'normal' | 'reviews' | 'extra' | 'all';
export const roundSize = 20;

export function parseStart(value: unknown): ReviewStart {
  return value === 'reviews' || value === 'extra' || value === 'all' ? value : 'normal';
}

export function parseLimit(value: unknown): DailyLimit {
  return dailyLimits.find(limit => String(limit) === value) ?? 10;
}

export function localDay(now: Date) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(midnight);
  tomorrow.setDate(midnight.getDate() + 1);
  return [midnight.toISOString(), tomorrow.toISOString()] as const;
}

export function combineCounts(rows: readonly QueueCounts[]): QueueCounts {
  const total: QueueCounts = { due: 0, fresh: 0, unseen: 0, nextAt: null, invalid: 0 };
  for (const row of rows) {
    total.due += row.due;
    total.fresh += row.fresh;
    total.unseen += row.unseen;
    total.invalid += row.invalid;
    if (row.nextAt && (!total.nextAt || row.nextAt < total.nextAt)) total.nextAt = row.nextAt;
  }
  return total;
}

export function planRound(counts: QueueCounts, budget: DailyBudget | null, start: ReviewStart = 'normal') {
  const remaining = !budget ? 0 : budget.limit === 'unlimited' ? Infinity : Math.max(0, budget.limit - budget.used);
  const available = Math.min(counts.fresh, remaining);
  const reviews = start === 'extra' ? 0 : Math.min(counts.due, start === 'all' ? Infinity : roundSize);
  let fresh = Math.min(available, roundSize - reviews);
  if (start === 'reviews' || !budget) fresh = 0;
  else if (start === 'all') fresh = counts.fresh;
  else if (start === 'extra') fresh = budget.limit === 0 ? 0 : Math.min(5, counts.fresh);
  return { reviews, fresh, available, size: reviews + fresh };
}
