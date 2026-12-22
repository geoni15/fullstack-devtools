import { describe, expect, it } from 'vitest';
import { mergeById } from './collections';

interface Item {
  id: string;
  rank: number;
  label: string;
}

describe('mergeById', () => {
  it('conserva el último incoming de cada id y su posición de origen', () => {
    const current: Item[] = [
      { id: 'a', rank: 0, label: 'actual' },
      { id: 'b', rank: 1, label: 'actual' },
    ];
    const replacement: Item = { id: 'a', rank: 2, label: 'primero' };
    const lastReplacement: Item = { id: 'a', rank: 3, label: 'último' };
    const incoming: Item[] = [replacement, { id: 'c', rank: 4, label: 'nuevo' }, lastReplacement];

    const merged = mergeById(current, incoming);

    expect(merged).toEqual([lastReplacement, current[1], incoming[1]]);
    expect(merged[0]).toBe(lastReplacement);
    expect(current[0]?.label).toBe('actual');
    expect(incoming).toHaveLength(3);
  });

  it('ordena por compare sin mutar las entradas', () => {
    const current: Item[] = [
      { id: 'b', rank: 2, label: 'b' },
      { id: 'a', rank: 1, label: 'a' },
    ];
    const incoming: Item[] = [{ id: 'c', rank: 0, label: 'c' }];

    const merged = mergeById(current, incoming, (left, right) => left.rank - right.rank);

    expect(merged.map((item) => item.id)).toEqual(['c', 'a', 'b']);
    expect(current.map((item) => item.id)).toEqual(['b', 'a']);
    expect(incoming.map((item) => item.id)).toEqual(['c']);
  });

  it('mantiene estable el orden de inserción cuando compare devuelve cero', () => {
    const current: Item[] = [
      { id: 'b', rank: 1, label: 'b' },
      { id: 'a', rank: 1, label: 'a' },
    ];
    const incoming: Item[] = [
      { id: 'a', rank: 1, label: 'a actualizado' },
      { id: 'c', rank: 1, label: 'c' },
    ];

    const merged = mergeById(current, incoming, () => 0);

    expect(merged.map((item) => item.id)).toEqual(['b', 'a', 'c']);
    expect(merged[1]?.label).toBe('a actualizado');
  });
});
