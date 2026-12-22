import type { InspectionSqlResult } from '@bdt/protocol';

export function cloneInspectionSqlResult(
  result: InspectionSqlResult | null | undefined,
  overrides: Partial<Pick<InspectionSqlResult, 'observedAt' | 'driver'>> = {},
): InspectionSqlResult | null {
  if (result === null || result === undefined) return null;
  return {
    columns: [...result.columns],
    rows: result.rows.map((row) => [...row]),
    rowCount: result.rowCount,
    truncated: result.truncated,
    observedAt: overrides.observedAt ?? result.observedAt,
    driver: overrides.driver ?? result.driver,
  };
}
