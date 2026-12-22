export interface SourceLocation {
  url?: string | null;
  line?: number | null;
  column?: number | null;
}

export function sourceLocationKey(location: SourceLocation | null | undefined): string | null {
  if (
    location === null ||
    location === undefined ||
    location.url === null ||
    location.url === undefined ||
    location.line === null ||
    location.line === undefined ||
    location.column === null ||
    location.column === undefined
  ) {
    return null;
  }
  return JSON.stringify([location.url, location.line, location.column]);
}

export function sameSourceLocation(
  left: SourceLocation | null | undefined,
  right: SourceLocation | null | undefined,
): boolean {
  const key = sourceLocationKey(left);
  return key !== null && key === sourceLocationKey(right);
}
