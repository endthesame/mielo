import type { ImageRegion } from './ocr';

type Size = { width: number; height: number };
type Point = { x: number; y: number };

export function cropPixels(image: Size, region: ImageRegion | null) {
  const box = region ?? { x: 0, y: 0, width: 1, height: 1 };
  const originX = Math.ceil(box.x * image.width);
  const originY = Math.ceil(box.y * image.height);
  const width = Math.floor((box.x + box.width) * image.width) - originX;
  const height = Math.floor((box.y + box.height) * image.height) - originY;
  if (![originX, originY, width, height].every(Number.isFinite) || originX < 0 || originY < 0 ||
      width < 1 || height < 1 || originX + width > image.width || originY + height > image.height) {
    throw new Error('Invalid area');
  }
  return { originX, originY, width, height };
}

export function fitPhoto(photo: Size, available: Size): Size {
  const scale = Math.min(available.width / photo.width, available.height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

export function selectionFromDrag(start: Point, end: Point, image: Size): ImageRegion | null {
  const clamp = (value: number, limit: number) => Math.min(limit, Math.max(0, value));
  const left = clamp(Math.min(start.x, end.x), image.width);
  const top = clamp(Math.min(start.y, end.y), image.height);
  const right = clamp(Math.max(start.x, end.x), image.width);
  const bottom = clamp(Math.max(start.y, end.y), image.height);
  if (right - left < 12 || bottom - top < 12) return null;
  const x = left / image.width;
  const y = top / image.height;
  return { x, y, width: right / image.width - x, height: bottom / image.height - y };
}

type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

export const cropCorners: readonly Corner[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];

export function cornerPosition(region: ImageRegion, corner: Corner): Point {
  return {
    x: region.x + (corner.endsWith('Right') ? region.width : 0),
    y: region.y + (corner.startsWith('bottom') ? region.height : 0),
  };
}

export function startCropDrag(start: Point, image: Size, region: ImageRegion | null) {
  const x = start.x / image.width;
  const y = start.y / image.height;
  const corner = region && cropCorners.find(handle => {
    const point = cornerPosition(region, handle);
    return Math.hypot((point.x - x) * image.width, (point.y - y) * image.height) <= 22;
  });
  const inside = region && x >= region.x && x <= region.x + region.width &&
    y >= region.y && y <= region.y + region.height;
  return { start, region, mode: corner || (inside ? 'move' : 'draw') } as const;
}

export function updateCropDrag(drag: ReturnType<typeof startCropDrag>, point: Point, image: Size): ImageRegion | null {
  const { start, region, mode } = drag;
  if (mode === 'draw' || !region) return selectionFromDrag(start, point, image) ?? region;

  const dx = (point.x - start.x) / image.width;
  const dy = (point.y - start.y) / image.height;
  const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
  if (mode === 'move') {
    return { ...region, x: clamp(region.x + dx, 0, 1 - region.width), y: clamp(region.y + dy, 0, 1 - region.height) };
  }

  const right = region.x + region.width;
  const bottom = region.y + region.height;
  const minWidth = Math.min(region.width, 12 / image.width);
  const minHeight = Math.min(region.height, 12 / image.height);
  const leftEdge = mode.endsWith('Left') ? clamp(region.x + dx, 0, right - minWidth) : region.x;
  const rightEdge = mode.endsWith('Right') ? clamp(right + dx, region.x + minWidth, 1) : right;
  const topEdge = mode.startsWith('top') ? clamp(region.y + dy, 0, bottom - minHeight) : region.y;
  const bottomEdge = mode.startsWith('bottom') ? clamp(bottom + dy, region.y + minHeight, 1) : bottom;
  return { x: leftEdge, y: topEdge, width: rightEdge - leftEdge, height: bottomEdge - topEdge };
}
