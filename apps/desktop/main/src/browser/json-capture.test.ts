import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  JSON_CAPTURE_DRAIN_EXPRESSION,
  JSON_CAPTURE_SOURCE,
  parseCapturedJson,
  parseJsonCaptureInfo,
} from './json-capture';

const unavailableModule = (name: string): never => {
  throw new Error(`Módulo no disponible: ${name}`);
};

function createCaptureContext() {
  return createContext({
    Error,
    process: {
      argv: ['node', 'C:/capture-test/server.js'],
      cwd: () => 'C:/capture-test',
      mainModule: undefined,
    },
    require: unavailableModule,
  });
}

function captureStart(context: ReturnType<typeof createCaptureContext>) {
  return runInContext(`(${JSON_CAPTURE_SOURCE})`, context) as Promise<string>;
}

function captureDrain(context: ReturnType<typeof createCaptureContext>) {
  return runInContext(`(${JSON_CAPTURE_DRAIN_EXPRESSION})`, context) as string;
}

describe('captura JSON en runtime', () => {
  it('el código inyectado y el drenaje son JavaScript válido', () => {
    expect(() => new Function(JSON_CAPTURE_SOURCE)).not.toThrow();
    expect(() => new Function(JSON_CAPTURE_DRAIN_EXPRESSION)).not.toThrow();
    expect(JSON_CAPTURE_SOURCE).toContain("const CAPTURE_VERSION = '1';");
  });

  it('instala un búfer vacío y lo drena sin drivers', async () => {
    const context = createCaptureContext();
    const raw = await captureStart(context);
    const info = parseJsonCaptureInfo(JSON.parse(raw) as unknown);
    expect(info).toEqual({ ok: true, hooks: ['JSON.parse', 'JSON.stringify'], error: null });
    expect(JSON.parse(captureDrain(context))).toEqual([]);
  });

  it('captura una llamada real a JSON.parse sin modificar globales del proceso', async () => {
    const context = createCaptureContext();
    await captureStart(context);
    const body = '{"saldo":1234}';
    const parsed = runInContext(`JSON.parse(${JSON.stringify(body)})`, context) as {
      saldo: number;
    };
    expect(parsed).toEqual({ saldo: 1234 });

    const executions = parseCapturedJson(captureDrain(context));
    expect(executions).toHaveLength(1);
    expect(executions[0]).toMatchObject({
      kind: 'parse',
      direction: 'internal',
      method: null,
      path: null,
      status: null,
      body,
      truncated: false,
    });
    expect(executions[0]?.frames).toEqual(expect.any(Array));
    expect(JSON.parse(captureDrain(context))).toEqual([]);
  });

  it('valida información, cuerpos, estados y marcos sin coerciones', () => {
    expect(
      parseJsonCaptureInfo({ ok: true, hooks: ['fetch', 'fetch', ''], error: '  aviso  ' }),
    ).toEqual({ ok: true, hooks: ['fetch'], error: 'aviso' });
    expect(parseJsonCaptureInfo([])).toBeNull();

    const raw = JSON.stringify([
      {
        kind: 'response',
        direction: 'in',
        method: ' GET ',
        path: ' /api/saldos?moneda=USD ',
        status: 200.9,
        at: 10,
        body: '  {"saldo":1234}  ',
        truncated: true,
        frames: [
          { functionName: ' listar ', file: ' C:/proyecto/server.js ', line: 4.8, column: -2 },
          { file: '', line: 1, column: 1 },
        ],
      },
      { kind: 'response', body: '{}', status: '200', at: null, frames: [] },
      { kind: 'desconocido', body: '{}' },
    ]);

    const executions = parseCapturedJson(raw);
    expect(executions).toHaveLength(2);
    expect(executions[0]).toMatchObject({
      kind: 'response',
      direction: 'in',
      method: 'GET',
      path: '/api/saldos?moneda=USD',
      status: 200,
      at: 10,
      body: '{"saldo":1234}',
      truncated: true,
      frames: [{ functionName: 'listar', file: 'C:/proyecto/server.js', line: 4, column: 0 }],
    });
    expect(Number.isFinite(executions[1]?.at)).toBe(true);
    expect(executions[1]?.status).toBeNull();
  });

  it('rechaza JSON mal formado, datos que no son lista y entradas sin cuerpo', () => {
    expect(parseCapturedJson('')).toEqual([]);
    expect(parseCapturedJson('{')).toEqual([]);
    expect(parseCapturedJson('{}')).toEqual([]);
    expect(parseCapturedJson('[{"kind":"parse","body":"   "}]')).toEqual([]);
  });
});
