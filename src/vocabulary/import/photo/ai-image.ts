import { File } from 'expo-file-system';
import type { ImageRegion } from './ocr';
import { cropPixels } from './photo-geometry';

export async function prepareImage(uri: string, region: ImageRegion | null) {
  const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const context = ImageManipulator.manipulate(uri, { maxWidth: 4096, maxHeight: 4096 });
  try {
    const upright = await context.renderAsync();
    try {
      const area = cropPixels(upright, region);
      const edit = ImageManipulator.manipulate(upright);
      try {
        edit.crop(area);
        if (Math.max(area.width, area.height) > 2048) {
          edit.resize(area.width >= area.height ? { width: 2048 } : { height: 2048 });
        }
        const output = await edit.renderAsync();
        try {
          const image = await output.saveAsync({ format: SaveFormat.JPEG, compress: 0.82 });
          const file = new File(image.uri);
          if (!file.size || file.size > 2 * 1024 * 1024) {
            file.delete();
            throw new Error('Invalid image size');
          }
          return file;
        } finally { output.release(); }
      } finally { edit.release(); }
    } finally { upright.release(); }
  } finally { context.release(); }
}
