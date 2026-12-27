export const papers = [
  { id: 'sage', name: 'Sage', paper: '#DCE7D8', ink: '#33583F' },
  { id: 'clay', name: 'Terracotta', paper: '#EED9CC', ink: '#7D432C' },
  { id: 'mist', name: 'Misty blue', paper: '#D9E3E5', ink: '#355465' },
  { id: 'lavender', name: 'Lavender', paper: '#E4DEE8', ink: '#604B6D' },
  { id: 'sand', name: 'Sand', paper: '#EEE4CC', ink: '#70551F' },
  { id: 'rose', name: 'Dusty rose', paper: '#EBDADB', ink: '#77444F' },
  { id: 'olive', name: 'Olive', paper: '#E3E5CF', ink: '#505D2C' },
  { id: 'linen', name: 'Linen', paper: '#E8E3D9', ink: '#5D5343' },
] as const;

export type DeckColor = typeof papers[number]['id'];

export function deckPaper(id: string, color?: DeckColor | null) {
  const chosen = papers.find(item => item.id === color);
  if (chosen) return chosen;
  // Preserve the five original color assignments for decks created before color selection.
  let index = 0;
  for (const char of id) index = (index * 31 + char.charCodeAt(0)) % 5;
  return papers[index];
}
