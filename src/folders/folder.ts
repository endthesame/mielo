export type Folder = { id: string; name: string };
export type FolderStats = { deckCount: number; wordCount: number; dueCount: number };
export type FolderWithStats = Folder & FolderStats;
