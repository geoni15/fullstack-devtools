import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { toPosixPath } from './posix';

describe('toPosixPath', () => {
  it('convierve solo el separador nativo a POSIX', () => {
    expect(toPosixPath(['src', 'nested', 'archivo.ts'].join(path.sep))).toBe(
      'src/nested/archivo.ts',
    );
    expect(toPosixPath('archivo.ts')).toBe('archivo.ts');
    expect(toPosixPath('')).toBe('');
  });

  it('conserva separadores repetidos y barras literales', () => {
    expect(toPosixPath(['src', '', 'archivo.ts'].join(path.sep))).toBe('src//archivo.ts');
    expect(toPosixPath('src\\archivo.ts')).toBe(
      path.sep === '\\' ? 'src/archivo.ts' : 'src\\archivo.ts',
    );
    expect(toPosixPath('src/archivo.ts')).toBe('src/archivo.ts');
  });
});
