import { File, Paths } from 'expo-file-system';

export function releasePickerFile(uri: string) {
  if (!uri.startsWith(Paths.join(Paths.cache, 'ImagePicker') + '/')) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // iOS can reclaim remaining picker files from the cache.
  }
}
