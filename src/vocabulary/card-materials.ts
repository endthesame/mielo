import type { Example } from './example';

export type CardImage = { name: string; mimeType?: string };
export type CardMaterials = { examples: Example[]; image: CardImage | null };
export type MaterialChanges = {
  examples?: Example[];
  removedExampleIds?: string[];
  // Missing means unchanged. Null explicitly removes the image.
  image?: CardImage | null;
};

export function materialChanges(examples: Example[] | undefined, image: CardImage | null | undefined,
  original: Example[]): MaterialChanges {
  if (!examples) return { image };
  const kept = examples.filter(item => item.text.trim()).map(item => ({
    ...item, text: item.text.trim(), translation: item.translation?.trim() || null,
  }));
  const previous = new Map(original.map(item => [item.id, item]));
  const ids = new Set(kept.map(item => item.id));
  return {
    image,
    removedExampleIds: original.filter(item => !ids.has(item.id)).map(item => item.id),
    examples: kept.filter(item => {
      const old = previous.get(item.id);
      return !old || old.text !== item.text || old.translation !== item.translation ||
        !!old.ai !== !!item.ai || old.gap?.start !== item.gap?.start || old.gap?.end !== item.gap?.end;
    }),
  };
}

export function changeSentence(item: Example, text: string): Example {
  if (text.trim() === item.text.trim()) return { ...item, text };
  // Positions in the previous sentence no longer describe the edited text.
  return { ...item, text, gap: null, corpus: item.corpus && {
    ...item.corpus, highlight: null, grammar: null,
  } };
}

export function exampleError(examples: Example[] = [], original: Example[] = []) {
  const previous = new Map(original.map(item => [item.id, item]));
  const key = (example: Example) => example.text.trim().normalize('NFC');
  for (const example of examples) {
    const old = previous.get(example.id);
    if (!key(example) && (example.translation?.trim() || old)) return 'Enter an example sentence.';
    if (example.ai && key(example) && (!old?.ai || old.text !== example.text) &&
      examples.some(other => other !== example && key(other) === key(example))) return 'Already in this deck';
  }
}
