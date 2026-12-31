// Keep earlier file identifiers readable. Automated cleanup only owns UUID-sized names.
export function isImageName(name: unknown): name is string {
  return typeof name === 'string' && /^[a-f0-9-]+\.(jpg|png|webp|heic)$/i.test(name);
}

export function isManagedImageName(name: unknown): name is string {
  return isImageName(name) && name.indexOf('.') === 36;
}
