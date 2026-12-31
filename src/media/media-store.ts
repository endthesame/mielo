import { isImageName, isManagedImageName } from './image-name';
import { t } from '../i18n/messages';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import type { CardImage } from '../vocabulary/card-materials';

const images = new Directory(Paths.document, 'media', 'images');

export function imageUri(fileName: string): string {
  // Use the identifier stored in the database, not an absolute device path.
  if (!isImageName(fileName)) throw new Error(t("Invalid image name."));
  return new File(images, fileName).uri;
}

export function deleteImageFiles(fileNames: string[]): void {
  for (const fileName of fileNames) {
    try { const file = new File(imageUri(fileName)); if (file.exists) file.delete(); }
    catch (error) { console.warn('Не удалось удалить изображение:', error); }
  }
}

export function stageImage(sourceUri: string, mimeType?: string): CardImage {
  const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic' };
  const extension = extensions[mimeType ?? ''] ?? 'jpg';
  const id = randomUUID();
  const fileName = `${id}.${extension}`;
  images.create({ intermediates: true, idempotent: true });
  const newFile = new File(imageUri(fileName));
  new File(sourceUri).copy(newFile);
  return { name: fileName, mimeType };
}

export function imageExists(image: CardImage) {
  return new File(imageUri(image.name)).exists;
}

// A crash can interrupt file deletion after a database commit. Only sweep at startup,
// before editors can stage new images that have not yet been saved to a draft.
export async function removeUnreferencedImages(loadReferences: () => Promise<ReadonlySet<string>>) {
  if (!images.exists) return;
  const referenced = await loadReferences();
  for (const entry of images.list()) {
    if (entry instanceof File && isManagedImageName(entry.name) && !referenced.has(entry.name)) {
      try { entry.delete(); } catch (error) { console.warn('Could not remove unused image:', error); }
    }
  }
}
