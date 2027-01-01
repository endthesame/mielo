import type { DownloadProgress } from '../downloads/verified-file';
import { deleteCorpus, getCorpusInfo, installCorpus, remoteCorpus } from '../korean-examples/corpus';
import { deleteDictionary, dictionaryDownloadSize, dictionaryInfo, installDictionary } from './japanese/dictionary';
import { deleteKiwiModel, getKiwiModelInfo, kiwiDownloadSize, prepareKiwiModel } from './korean/kiwi-model';

export type PackInfo = { complete: boolean; downloadSize: number | null } | null;

export type StudyPack = {
  code: string;
  bytes: number | null;
  info: () => PackInfo | Promise<PackInfo>;
  install: (progress: DownloadProgress, signal?: AbortSignal) => Promise<void>;
  remove: () => void | Promise<void>;
};

export const formPacks: StudyPack[] = [
  { code: 'ko', bytes: kiwiDownloadSize, info: getKiwiModelInfo, install: prepareKiwiModel, remove: deleteKiwiModel },
  { code: 'ja', bytes: dictionaryDownloadSize, info: dictionaryInfo, install: installDictionary, remove: deleteDictionary },
];

export const examplePacks: StudyPack[] = [{
  code: 'ko',
  bytes: remoteCorpus?.size ?? null,
  info: async () => await getCorpusInfo() ? { complete: true, downloadSize: remoteCorpus?.size ?? null } : null,
  install: installCorpus,
  remove: deleteCorpus,
}];
