import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formatClock } from './time';

const originalTimezone = process.env.TZ;

beforeAll(() => {
  process.env.TZ = 'UTC';
});

afterAll(() => {
  if (originalTimezone === undefined) {
    delete process.env.TZ;
  } else {
    process.env.TZ = originalTimezone;
  }
});

describe('formatClock', () => {
  it('formatea el instante cero con milisegundos', () => {
    expect(formatClock(0, 'seconds')).toBe('00:00:00');
    expect(formatClock(0, 'milliseconds')).toBe('00:00:00.000');
  });

  it('mantiene los milisegundos y rellena horas, minutos y segundos', () => {
    const at = Date.UTC(2025, 0, 2, 3, 4, 5, 999);
    expect(formatClock(at, 'seconds')).toBe('03:04:05');
    expect(formatClock(at, 'milliseconds')).toBe('03:04:05.999');
  });

  it('formatea la medianoche', () => {
    const midnight = Date.UTC(2025, 0, 2, 0, 0, 0, 0);
    expect(formatClock(midnight, 'seconds')).toBe('00:00:00');
    expect(formatClock(midnight, 'milliseconds')).toBe('00:00:00.000');
  });
});
