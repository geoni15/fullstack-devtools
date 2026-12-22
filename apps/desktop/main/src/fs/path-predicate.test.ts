import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { isPathWithin } from './path-predicate';

const root = path.resolve('proyecto');

describe('isPathWithin', () => {
  it('incluye la raíz por defecto y permite excluirla', () => {
    expect(isPathWithin(root, root)).toBe(true);
    expect(isPathWithin(root, root, { includeRoot: true })).toBe(true);
    expect(isPathWithin(root, root, { includeRoot: false })).toBe(false);
  });

  it('acepta hijos aunque se excluya la raíz', () => {
    const target = path.join(root, 'src', 'app.ts');
    expect(isPathWithin(root, target)).toBe(true);
    expect(isPathWithin(root, target, { includeRoot: false })).toBe(true);
  });

  it('rechaza hermanos que solo comparten el prefijo', () => {
    expect(isPathWithin(root, path.join(`${root}-hermano`, 'app.ts'))).toBe(false);
  });

  it('rechaza el padre directo', () => {
    expect(isPathWithin(root, path.dirname(root))).toBe(false);
  });

  it.skipIf(process.platform !== 'win32')('rechaza rutas absolutas en otra unidad', () => {
    expect(isPathWithin('C:\\proyecto', 'D:\\proyecto\\archivo.ts')).toBe(false);
  });

  it.skipIf(process.platform !== 'win32')('comprueba rutas UNC por recurso compartido', () => {
    const uncRoot = '\\\\servidor\\recurso\\proyecto';
    expect(isPathWithin(uncRoot, '\\\\servidor\\recurso\\proyecto\\src\\app.ts')).toBe(true);
    expect(isPathWithin(uncRoot, '\\\\servidor\\otro\\proyecto\\app.ts')).toBe(false);
  });
});
