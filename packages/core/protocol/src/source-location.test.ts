import { describe, expect, it } from 'vitest';
import { sameSourceLocation, sourceLocationKey, type SourceLocation } from './source-location';

const location: SourceLocation = {
  url: 'http://localhost:5173/src/app.ts',
  line: 12,
  column: 7,
};

describe('sameSourceLocation', () => {
  it('acepta la misma ubicación exacta', () => {
    expect(sameSourceLocation(location, { ...location })).toBe(true);
    expect(sourceLocationKey(location)).toBe(sourceLocationKey({ ...location }));
  });

  it('rechaza la misma URL y línea con distinta columna', () => {
    const other = { ...location, column: 8 };
    expect(sameSourceLocation(location, other)).toBe(false);
    expect(sourceLocationKey(other)).not.toBe(sourceLocationKey(location));
  });

  it('no confunde el mismo nombre con un sitio distinto', () => {
    const named = { ...location, name: 'loadProducts' };
    const other = { ...named, url: 'http://localhost:5173/src/products.ts', line: 20 };
    expect(sameSourceLocation(named, other)).toBe(false);
  });

  it.each(['url', 'line', 'column'] as const)('rechaza el campo %s nulo', (field) => {
    const incomplete: SourceLocation = { ...location, [field]: null };
    expect(sameSourceLocation(location, incomplete)).toBe(false);
    expect(sameSourceLocation(incomplete, location)).toBe(false);
    expect(sourceLocationKey(incomplete)).toBeNull();
  });

  it('rechaza ubicaciones ausentes', () => {
    expect(sameSourceLocation(null, location)).toBe(false);
    expect(sameSourceLocation(location, undefined)).toBe(false);
    expect(sourceLocationKey(undefined)).toBeNull();
  });

  it.each([
    ['http://localhost:5173/src/app.ts/', 'http://localhost:5173/src/app.ts'],
    ['http://LOCALHOST:5173/src/app.ts', 'http://localhost:5173/src/app.ts'],
    ['http://localhost:5173/src/../src/app.ts', 'http://localhost:5173/src/app.ts'],
    ['http://localhost:80/src/app.ts', 'http://localhost/src/app.ts'],
  ])('no normaliza las URLs %s y %s', (leftUrl, rightUrl) => {
    const left = { ...location, url: leftUrl };
    const right = { ...location, url: rightUrl };
    expect(sameSourceLocation(left, right)).toBe(false);
    expect(sourceLocationKey(left)).not.toBe(sourceLocationKey(right));
  });
});
