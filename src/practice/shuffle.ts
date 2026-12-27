export function shuffle<T>(values: Iterable<T>): T[] {
  const result = Array.from(values);
  for (let index = result.length - 1; index > 0; index--) {
    const swap = Math.floor(Math.random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

// Lazy Fisher–Yates. Store only swaps for positions that haven't been drawn yet.
export function* randomOrder<T>(items: readonly T[]): Generator<T> {
  const swaps = new Map<number, number>();
  for (let last = items.length - 1; last >= 0; last--) {
    const index = Math.floor(Math.random() * (last + 1));
    const selected = swaps.get(index) ?? index;
    if (index !== last) swaps.set(index, swaps.get(last) ?? last);
    swaps.delete(last);
    yield items[selected];
  }
}
