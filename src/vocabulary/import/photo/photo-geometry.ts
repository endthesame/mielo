import type { ImageRegion } from './ocr';

type Size = { width: number; height: number };
type Point = { x: number; y: number };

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
