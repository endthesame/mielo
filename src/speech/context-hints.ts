export function pickSpeechHints(values: readonly string[], random = Math.random): string[] {
  const hints = [...new Set(values.map((value) => value.trim()).filter((value) => value && value.length <= 60))];
  if (hints.length < 5) return [];
  const count = Math.min(20, hints.length);
  for (let index = 0; index < count; index++) {
    const next = index + Math.floor(random() * (hints.length - index));
    [hints[index], hints[next]] = [hints[next], hints[index]];
  }
  return hints.slice(0, count);
}
