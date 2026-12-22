import { describe, expect, it } from 'vitest';
import { findJsonTextMatches } from './json-provenance';
import type { CapturedRequest } from '@bdt/protocol';

function request(
  overrides: Partial<CapturedRequest> & Pick<CapturedRequest, 'id' | 'responseBody'>,
): CapturedRequest {
  return {
    method: 'GET',
    url: 'http://localhost:3000/api/accounts',
    host: 'localhost:3000',
    path: '/api/accounts',
    resourceType: 'Fetch',
    origin: 'backend',
    outcome: 'finished',
    statusCode: 200,
    mimeType: 'application/json',
    startedAt: 1000,
    wallStartedAt: 1000,
    durationMs: 20,
    error: null,
    initiator: null,
    headers: {},
    responseHeaders: {},
    requestBody: null,
    ...overrides,
  };
}

function body(value: unknown): CapturedRequest['responseBody'] {
  return { text: JSON.stringify(value), truncated: false };
}

describe('findJsonTextMatches con moneda formateada', () => {
  it('casa RD$1,234.00 con un campo numérico 1234 de la respuesta', () => {
    const requests = [request({ id: 'req1', responseBody: body({ balance: 1234 }) })];
    const matches = findJsonTextMatches(requests, 'RD$1,234.00', 5);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.requestId).toBe('req1');
    expect(matches[0]?.key).toBe('balance');
  });

  it('casa RD$1,234.00 con un campo de texto "1234.00"', () => {
    const requests = [request({ id: 'req1', responseBody: body({ balance: '1234.00' }) })];
    const matches = findJsonTextMatches(requests, 'RD$1,234.00', 5);
    expect(matches.length).toBeGreaterThan(0);
    expect(matches[0]?.requestId).toBe('req1');
  });

  it('casa el valor dentro de un arreglo de filas', () => {
    const requests = [
      request({
        id: 'req1',
        responseBody: body({ rows: [{ id: 7, balance: 1234 }, { id: 8, balance: 99 }] }),
      }),
    ];
    const matches = findJsonTextMatches(requests, 'RD$1,234.00', 5);
    expect(matches.some((match) => match.requestId === 'req1')).toBe(true);
  });

  it('no casa cuando ningún cuerpo contiene el valor', () => {
    const requests = [request({ id: 'req1', responseBody: body({ balance: 9999 }) })];
    const matches = findJsonTextMatches(requests, 'RD$1,234.00', 5);
    expect(matches.length).toBe(0);
  });
});