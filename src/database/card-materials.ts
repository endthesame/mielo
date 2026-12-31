import type { SQLiteDatabase } from 'expo-sqlite';
import { normalizeExample } from '../languages/korean/match';
import type { CardImage, MaterialChanges } from '../vocabulary/card-materials';

export async function referencedImageNames(db: SQLiteDatabase) {
  const rows = await db.getAllAsync<{ local_uri: string }>(`
    SELECT local_uri FROM media_assets
    UNION ALL
    SELECT json_extract(row.value, '$.image.name') FROM vocabulary_drafts d,
      json_each(d.payload, '$.rows') row WHERE json_extract(d.payload, '$.source') = 'manual'
      AND json_type(row.value, '$.image.name') = 'text'`);
  return new Set(rows.map(row => row.local_uri));
}

export async function readImage(db: SQLiteDatabase, wordId: string): Promise<CardImage | null> {
  const row = await db.getFirstAsync<{ name: string; mime: string | null }>(
    `SELECT m.local_uri AS name, m.mime_type AS mime FROM media_assets m
      JOIN vocabulary_media vm ON vm.media_id = m.id WHERE vm.vocabulary_id = ?`, wordId);
  return row && { name: row.name, mimeType: row.mime ?? undefined };
}

// The caller owns the word transaction and deletes the old file only after commit.
export async function writeMaterials(tx: SQLiteDatabase, wordId: string, changes: MaterialChanges) {
  for (const id of changes.removedExampleIds ?? []) {
    const row = await tx.getFirstAsync<{ text: string; source_type: string }>(
      'SELECT text, source_type FROM examples WHERE id = ? AND vocabulary_id = ?', id, wordId);
    if (row?.source_type === 'korean-corpus') {
      await tx.runAsync('INSERT OR IGNORE INTO dismissed_corpus_examples VALUES (?, ?)', wordId, normalizeExample(row.text));
    }
    await tx.runAsync('DELETE FROM examples WHERE id = ? AND vocabulary_id = ?', id, wordId);
  }
  for (const example of changes.examples ?? []) {
    const result = await tx.runAsync(`INSERT INTO examples
      (id, vocabulary_id, text, translation, source_type, gap_start, gap_end, gap_mode, gap_grammar) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        text = excluded.text, translation = excluded.translation,
        source_type = CASE WHEN excluded.source_type = 'ai' THEN 'ai' ELSE source_type END,
        gap_mode = excluded.gap_mode, gap_start = excluded.gap_start, gap_end = excluded.gap_end,
        gap_grammar = CASE WHEN excluded.gap_grammar IS NOT NULL THEN excluded.gap_grammar
          WHEN text = excluded.text AND gap_start IS excluded.gap_start
          AND gap_end IS excluded.gap_end THEN gap_grammar END,
        highlight_start = CASE WHEN text = excluded.text THEN highlight_start END,
        highlight_end = CASE WHEN text = excluded.text THEN highlight_end END,
        translation_original = CASE WHEN translation IS excluded.translation THEN translation_original ELSE 0 END
      WHERE vocabulary_id = excluded.vocabulary_id`,
      example.id, wordId, example.text, example.translation, example.ai ? 'ai' : 'manual',
      example.gap?.start ?? null, example.gap?.end ?? null, example.gapMode ?? null, example.grammar ?? null);
    if (!result.changes) throw new Error('Example belongs to another word');
  }
  const image = changes.image;
  if (image === undefined) return [];
  const previous = await readImage(tx, wordId);
  if (previous) {
    await tx.runAsync('DELETE FROM vocabulary_media WHERE vocabulary_id = ?', wordId);
    await tx.runAsync('DELETE FROM media_assets WHERE local_uri = ?', previous.name);
  }
  if (image) {
    const id = image.name.split('.')[0];
    await tx.runAsync('INSERT INTO media_assets (id, kind, local_uri, mime_type, created_at) VALUES (?, ?, ?, ?, ?)',
      id, 'image', image.name, image.mimeType ?? null, new Date().toISOString());
    await tx.runAsync('INSERT INTO vocabulary_media (vocabulary_id, media_id) VALUES (?, ?)', wordId, id);
  }
  return previous && previous.name !== image?.name ? [previous.name] : [];
}
