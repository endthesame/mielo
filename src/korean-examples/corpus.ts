import { t } from '../i18n/messages';
import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

const corpusDirectory = () => new Directory(Paths.document, 'korean-examples');
const installedCorpus = () => new File(corpusDirectory(), 'corpus.sqlite');
const revisionPattern = /^[a-zA-Z0-9._-]{1,100}$/u;
const maxSize = 256 * 1024 * 1024;
const url = process.env.EXPO_PUBLIC_KOREAN_CORPUS_URL;
const sha256 = process.env.EXPO_PUBLIC_KOREAN_CORPUS_SHA256;
const size = Number(process.env.EXPO_PUBLIC_KOREAN_CORPUS_SIZE);
export const remoteCorpus = url?.startsWith('https://') && /^[a-f0-9]{64}$/u.test(sha256 ?? '') &&
  Number.isSafeInteger(size) && size > 0 && size <= maxSize ? { url, sha256, size } : null;

let installing = false;
let readers = 0;

export async function withCorpus<T>(action: (db: SQLiteDatabase, revision: string) => Promise<T>): Promise<T> {
  const installed = installedCorpus();
  if (!installed.exists || installing) throw new Error('Corpus is unavailable');
  readers++;
  try {
    return await readCorpus(installed, action);
  } finally {
    readers--;
  }
}

async function readCorpus<T>(file: File, action: (db: SQLiteDatabase, revision: string) => Promise<T>) {
  const db = await openDatabaseAsync(file.name, { useNewConnection: true }, file.parentDirectory.uri);
  try {
    await db.execAsync('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;');
    const format = await db.getFirstAsync<{ application_id: number }>('PRAGMA application_id');
    const schema = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (format?.application_id !== 1296649291 || schema?.user_version !== 1) throw new Error('Unknown corpus format');
    const revision = (await db.getFirstAsync<{ revision: string }>('SELECT revision FROM metadata'))?.revision;
    if (!revision || !revisionPattern.test(revision)) throw new Error('Invalid corpus revision');
    return await action(db, revision);
  } finally {
    await db.closeAsync();
  }
}

export function getCorpusInfo() {
  const installed = installedCorpus();
  if (!installed.exists) return Promise.resolve(null);
  return withCorpus(async (_, revision) => ({ revision, size: installed.size }));
}

export async function installCorpus(onProgress: (percent: number | null) => void) {
  if (!remoteCorpus) throw new Error('Corpus download is not configured');
  if (installing || readers) throw new Error('Corpus is in use');
  const directory = corpusDirectory();
  const installed = installedCorpus();
  if (installed.exists) throw new Error('Remove the current corpus before installing a new one');
  const staged = new File(directory, 'corpus-staging.sqlite');
  installing = true;
  try {
    directory.create({ idempotent: true, intermediates: true });
    if (staged.exists) staged.delete();
    let percent = 0;
    await File.downloadFileAsync(remoteCorpus.url, staged, {
      onProgress: ({ bytesWritten }) => {
        // The size in the build config also works when the response has no Content-Length.
        const next = Math.min(100, Math.floor(bytesWritten / remoteCorpus.size * 100));
        if (next <= percent) return;
        percent = next;
        onProgress(percent);
      },
    });
    onProgress(null);
    if (staged.size !== remoteCorpus.size || await staged.digest('SHA-256') !== remoteCorpus.sha256) {
      throw new Error('Corpus verification failed');
    }
    await readCorpus(staged, async (db) => {
      const row = await db.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check(1)');
      if (row?.quick_check !== 'ok') throw new Error('Invalid corpus database');
      const tables = await db.getAllAsync<{ name: string }>(
        "SELECT name FROM pragma_table_list WHERE schema = 'main' AND type = 'table' AND name IN ('metadata', 'sentences', 'surface_index', 'lemma_index')"
      );
      if (tables.length !== 4) throw new Error('Invalid corpus schema');
      await db.getFirstAsync('SELECT id, text, source, level, en, en_original, ru, ru_original, tokens, word_count FROM sentences LIMIT 1');
      await db.getFirstAsync('SELECT term, sentence_id FROM surface_index LIMIT 1');
      await db.getFirstAsync('SELECT term, sentence_id FROM lemma_index LIMIT 1');
    });
    staged.move(installed);
  } finally {
    const leftover = new File(directory, 'corpus-staging.sqlite');
    try { if (leftover.exists) leftover.delete(); }
    finally { installing = false; }
  }
}

export function deleteCorpus() {
  if (installing || readers) throw new Error('Corpus is in use');
  const installed = installedCorpus();
  if (installed.exists) installed.delete();
}

export const formatMegabytes = (bytes: number) => t("{size} MB", { size: Math.ceil(bytes / 1_000_000) });
