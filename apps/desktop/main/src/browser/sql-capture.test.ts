import { createContext, runInContext, runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  CAPTURE_CLIP_SOURCE,
  CAPTURE_MODULE_API_SOURCE,
  CAPTURE_MODULE_BASES_SOURCE,
  CAPTURE_MODULE_LOADERS_SOURCE,
  CAPTURE_MODULE_LOAD_SOURCE,
  CAPTURE_PARSE_FRAME_SOURCE,
  CAPTURE_STACK_SOURCE,
} from './capture-runtime';
import {
  JSON_CAPTURE_DRAIN_EXPRESSION,
  JSON_CAPTURE_SOURCE,
  parseCapturedJson,
} from './json-capture';
import {
  SQL_CAPTURE_DRAIN_EXPRESSION,
  SQL_CAPTURE_SOURCE,
  parseCapturedSql,
  parseSqlCaptureInfo,
} from './sql-capture';

type ModuleLoader = (name: string) => unknown;

const unavailableModule = (name: string): never => {
  throw new Error(`Módulo no disponible: ${name}`);
};

function createCaptureContext(
  errorConstructor: new () => Error = Error,
  require: ModuleLoader = unavailableModule,
  extra: Record<string, unknown> = {},
) {
  return createContext({
    Error: errorConstructor,
    process: {
      argv: ['node', 'C:/capture-test/server.js'],
      cwd: () => 'C:/capture-test',
      mainModule: undefined,
    },
    require,
    ...extra,
  });
}

function sqlStart(context: ReturnType<typeof createCaptureContext>) {
  return runInContext(`(${SQL_CAPTURE_SOURCE})`, context) as Promise<string>;
}

function sqlDrain(context: ReturnType<typeof createCaptureContext>) {
  return runInContext(`(${SQL_CAPTURE_DRAIN_EXPRESSION})`, context) as string;
}

describe('captura SQL en runtime', () => {
  it('el código inyectado y el drenaje son JavaScript válido', () => {
    expect(() => {
      new Function(SQL_CAPTURE_SOURCE);
    }).not.toThrow();
    expect(() => {
      new Function(SQL_CAPTURE_DRAIN_EXPRESSION);
    }).not.toThrow();
    expect(SQL_CAPTURE_SOURCE).toContain("const CAPTURE_VERSION = '9';");
  });

  it('instala un búfer vacío y lo drena sin drivers', async () => {
    const context = createCaptureContext();
    const raw = await sqlStart(context);
    const info = parseSqlCaptureInfo(JSON.parse(raw) as unknown);
    expect(info).toEqual({ ok: true, drivers: [], prisma: false, error: null });
    expect(JSON.parse(sqlDrain(context))).toEqual([]);
  });

  it('interpola una sola vez los fragmentos comunes en ambos inyectables', () => {
    const commonSources = {
      clip: CAPTURE_CLIP_SOURCE,
      parseFrame: CAPTURE_PARSE_FRAME_SOURCE,
      captureStack: CAPTURE_STACK_SOURCE,
      moduleApi: CAPTURE_MODULE_API_SOURCE,
      bases: CAPTURE_MODULE_BASES_SOURCE,
      loaders: CAPTURE_MODULE_LOADERS_SOURCE,
      load: CAPTURE_MODULE_LOAD_SOURCE,
    };
    for (const [name, source] of Object.entries(commonSources)) {
      expect(JSON_CAPTURE_SOURCE.split(source), name).toHaveLength(2);
      expect(SQL_CAPTURE_SOURCE.split(source), name).toHaveLength(2);
    }
  });

  it('conserva el orden y los fallbacks de los module loaders', () => {
    const calls: string[] = [];
    const direct = { name: 'direct' };
    const main = { name: 'main' };
    const first = { name: 'first' };
    const second = { name: 'second' };
    const require: ModuleLoader = (name) => {
      calls.push(`require:${name}`);
      if (name === 'direct') return direct;
      throw new Error(`Sin require: ${name}`);
    };
    const mainRequire: ModuleLoader = (name) => {
      calls.push(`main:${name}`);
      if (name === 'main') return main;
      throw new Error(`Sin require principal: ${name}`);
    };
    const createdLoaders = new Map<string, ModuleLoader>([
      [
        'C:/capture-test/server.js',
        (name) => {
          calls.push(`primero:${name}`);
          if (name === 'first') return first;
          throw new Error(`Sin primer loader: ${name}`);
        },
      ],
      [
        'C:/capture-test/index.js',
        (name) => {
          calls.push(`segundo:${name}`);
          if (name === 'second') return second;
          throw new Error(`Sin segundo loader: ${name}`);
        },
      ],
    ]);
    const runtimeProcess = {
      argv: ['node', 'C:/capture-test/server.js'],
      cwd: () => 'C:/capture-test',
      mainModule: { require: mainRequire },
      getBuiltinModule(name: string) {
        calls.push(`builtin:${name}`);
        return {
          createRequire(base: string) {
            calls.push(`createRequire:${base}`);
            return createdLoaders.get(base) ?? unavailableModule;
          },
        };
      },
    };
    const runtime = runInNewContext(
      `(() => {
        ${CAPTURE_MODULE_API_SOURCE}
        ${CAPTURE_MODULE_BASES_SOURCE}
        ${CAPTURE_MODULE_LOADERS_SOURCE}
        ${CAPTURE_MODULE_LOAD_SOURCE}
        return { bases, loaders, load };
      })()`,
      { process: runtimeProcess, require },
    ) as { bases: string[]; loaders: ModuleLoader[]; load: ModuleLoader };

    expect(runtime.bases).toEqual(['C:/capture-test/server.js', 'C:/capture-test/index.js']);
    expect(runtime.loaders).toHaveLength(4);
    expect(runtime.loaders[0]).toBe(require);
    expect(runtime.load('direct')).toBe(direct);
    expect(runtime.load('main')).toBe(main);
    expect(runtime.load('first')).toBe(first);
    expect(runtime.load('second')).toBe(second);
    expect(runtime.load('missing')).toBeNull();
    expect(calls).toEqual([
      'builtin:node:module',
      'createRequire:C:/capture-test/server.js',
      'createRequire:C:/capture-test/index.js',
      'require:direct',
      'require:main',
      'main:main',
      'require:first',
      'main:first',
      'primero:first',
      'require:second',
      'main:second',
      'primero:second',
      'segundo:second',
      'require:missing',
      'main:missing',
      'primero:missing',
      'segundo:missing',
    ]);
  });

  it('produce los mismos marcos filtrados y recortados en JSON y SQL', async () => {
    const longFunction = 'f'.repeat(140);
    const longFile = `C:/capture-test/${'r'.repeat(500)}.js`;
    const stack = [
      'Error: captura',
      '    at oculto (C:/capture-test/__bdt/helper.js:1:2)',
      '    at modulo (C:/capture-test/node_modules/pkg/index.js:3:4)',
      '    at interno (node:internal/timers:5:6)',
      '    at legacy (internal/timers.js:6:7)',
      '    at nativo (node:fs:7:8)',
      `    at ${longFunction} (${longFile}:10:11)`,
      '    at C:/capture-test/segundo.js:12:13',
      '    at tercero (C:/capture-test/tercero.js:14:15)',
      '    at cuarto (C:/capture-test/cuarto.js:16:17)',
      '    at quinto (C:/capture-test/quinto.js:18:19)',
    ].join('\n');
    class CaptureError extends Error {
      constructor() {
        super('captura');
        this.stack = stack;
      }
    }
    const expectedFrames = [
      {
        functionName: longFunction.slice(0, 120),
        file: longFile.slice(0, 400),
        line: 10,
        column: 11,
      },
      { functionName: null, file: 'C:/capture-test/segundo.js', line: 12, column: 13 },
      { functionName: 'tercero', file: 'C:/capture-test/tercero.js', line: 14, column: 15 },
      { functionName: 'cuarto', file: 'C:/capture-test/cuarto.js', line: 16, column: 17 },
    ];

    const jsonContext = createCaptureContext(CaptureError);
    const jsonStart = runInContext(`(${JSON_CAPTURE_SOURCE})`, jsonContext) as Promise<string>;
    await jsonStart;
    runInContext(`JSON.parse(${JSON.stringify('{"valor":1}')})`, jsonContext);
    const jsonDrain = runInContext(`(${JSON_CAPTURE_DRAIN_EXPRESSION})`, jsonContext) as string;
    const jsonExecutions = parseCapturedJson(jsonDrain);

    class FakeClient {
      query(): undefined {
        return undefined;
      }
    }
    const pg = { Client: FakeClient };
    const sqlContext = createCaptureContext(
      CaptureError,
      (name) => (name === 'pg' ? pg : unavailableModule(name)),
      { Client: FakeClient },
    );
    await sqlStart(sqlContext);
    runInContext('new Client().query("SELECT 1")', sqlContext);
    const sqlExecutions = parseCapturedSql(sqlDrain(sqlContext));

    expect(jsonExecutions).toHaveLength(1);
    expect(sqlExecutions).toHaveLength(1);
    expect(jsonExecutions[0]?.frames).toEqual(expectedFrames);
    expect(sqlExecutions[0]?.frames).toEqual(expectedFrames);
    expect(sqlExecutions[0]).toMatchObject({ driver: 'pg', sql: 'SELECT 1', sample: null });
  });

  it('descarta capturas sin driver o sin SQL', () => {
    const raw = JSON.stringify([
      {
        driver: 'pg',
        sql: '  SELECT  1 ',
        at: 10,
        frames: [
          { functionName: 'listar', file: 'C:/proyecto/server.js', line: 4, column: 3 },
          { file: '', line: 0, column: 0 },
        ],
      },
      { driver: '', sql: 'SELECT 2', at: 11, frames: [] },
      { driver: 'pg', sql: '   ', at: 12, frames: [] },
      { driver: 'mysql2', sql: 'UPDATE t SET a = 1', at: 'x', frames: 'no' },
    ]);
    const executions = parseCapturedSql(raw);
    expect(executions).toHaveLength(2);
    expect(executions[0]?.driver).toBe('pg');
    expect(executions[0]?.sql).toBe('SELECT  1');
    expect(executions[0]?.frames).toHaveLength(1);
    expect(executions[0]?.frames[0]?.line).toBe(4);
    expect(executions[1]?.driver).toBe('mysql2');
    expect(executions[1]?.frames).toEqual([]);
    expect(Number.isFinite(executions[1]?.at)).toBe(true);
  });

  it('valida la información de arranque de la captura', () => {
    expect(
      parseSqlCaptureInfo({ ok: true, drivers: ['pg', 'pg', ''], prisma: true, error: null }),
    ).toEqual({ ok: true, drivers: ['pg'], prisma: true, error: null });
    expect(parseSqlCaptureInfo('no')).toBeNull();
    expect(parseSqlCaptureInfo({ ok: false, drivers: 'pg', prisma: 'sí' })?.drivers).toEqual([]);
  });
});
