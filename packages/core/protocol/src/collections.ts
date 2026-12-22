export function mergeById<T extends { id: string }>(
  current: readonly T[],
  incoming: readonly T[],
  compare?: (left: T, right: T) => number,
): T[] {
  const merged = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    merged.set(item.id, item);
  }
  return [...merged.values()].sort(compare);
}
