import { describe, expect, it } from 'vitest';
import { stripQuery } from './request-path';

describe('stripQuery', () => {
  it.each([
    ['/api/items', '/api/items'],
    ['/api/items?page=2', '/api/items'],
    ['/api/items?page=2?limit=3', '/api/items'],
    ['/api/a%3Fb', '/api/a%3Fb'],
    ['/api/items#section', '/api/items#section'],
    ['', ''],
  ])('conserva la ruta de %s', (input, expected) => {
    expect(stripQuery(input)).toBe(expected);
  });
});
