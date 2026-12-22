import { describe, expect, it } from 'vitest';
import { asRecord, cleanString, finiteNumber } from './guards';

describe('guards de entrada', () => {
  it('acepta objetos no nulos y rechaza arrays y no-objetos', () => {
    const value = { nombre: 'valor' };
    expect(asRecord(value)).toBe(value);
    expect(asRecord(Object.create(null) as unknown)).not.toBeNull();

    for (const candidate of [null, undefined, [], ['valor'], 'valor', 1, true, () => undefined]) {
      expect(asRecord(candidate)).toBeNull();
    }
  });

  it('exige strings, recorta espacios y limita la longitud sin normalizar el interior', () => {
    expect(cleanString('  valor  ', 20)).toBe('valor');
    expect(cleanString('  a  b  ', 20)).toBe('a  b');
    expect(cleanString('  abcdef  ', 3)).toBe('abc');

    for (const candidate of ['', ' \n\t ', null, undefined, 1, true, {}, []]) {
      expect(cleanString(candidate, 20)).toBeNull();
    }
  });

  it('acepta solo números finitos', () => {
    expect(finiteNumber(0)).toBe(0);
    expect(finiteNumber(-1.5)).toBe(-1.5);

    for (const candidate of [Number.NaN, Infinity, -Infinity, '1', null, undefined]) {
      expect(finiteNumber(candidate)).toBeNull();
    }
  });
});
