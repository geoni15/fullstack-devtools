import { describe, expect, it } from 'vitest';
import type { InspectionSqlResult } from '@bdt/protocol';
import { cloneInspectionSqlResult } from './sql-result';

const result: InspectionSqlResult = {
  columns: ['id', 'name'],
  rows: [
    [1, 'uno'],
    [2, null],
  ],
  rowCount: 2,
  truncated: false,
  observedAt: 100,
  driver: 'pg',
};

describe('cloneInspectionSqlResult', () => {
  it('clona columnas y filas sin alias', () => {
    const cloned = cloneInspectionSqlResult(result);
    expect(cloned).toEqual(result);
    expect(cloned).not.toBe(result);
    cloned?.columns.push('extra');
    cloned?.rows[0]?.push(true);
    expect(result.columns).toEqual(['id', 'name']);
    expect(result.rows[0]).toEqual([1, 'uno']);
  });

  it('conserva nulos y permite overrides de metadatos', () => {
    expect(cloneInspectionSqlResult(null)).toBeNull();
    expect(cloneInspectionSqlResult(undefined)).toBeNull();
    expect(cloneInspectionSqlResult(result, { observedAt: 200, driver: 'mysql2' })).toMatchObject({
      observedAt: 200,
      driver: 'mysql2',
      rowCount: 2,
      truncated: false,
    });
  });
});
