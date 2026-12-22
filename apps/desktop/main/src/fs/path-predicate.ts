import path from 'node:path';

export function isPathWithin(
  root: string,
  target: string,
  options?: { includeRoot?: boolean },
): boolean {
  const relative = path.relative(root, target);
  if (relative === '') {
    return options?.includeRoot ?? true;
  }
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
