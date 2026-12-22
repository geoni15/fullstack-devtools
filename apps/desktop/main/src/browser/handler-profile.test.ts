import type { HandlerProfile } from '@bdt/protocol';
import { describe, expect, it } from 'vitest';
import {
  HANDLER_PROFILE_CALL_SOURCE,
  HANDLER_PROFILE_HELPER_SOURCE,
  profileFromSource,
} from './handler-profile';

interface InjectedHandlerInfo {
  name: string | null;
  source: string | null;
  profile: HandlerProfile | null;
}

const profileOfHandler = new Function(`
${HANDLER_PROFILE_HELPER_SOURCE}
return profileOfHandler;
`)() as (fn: unknown) => InjectedHandlerInfo;

const profileHandlerCall = new Function(`return (${HANDLER_PROFILE_CALL_SOURCE});`)() as (
  this: unknown,
) => InjectedHandlerInfo;

function normal(first: number, second: number): number {
  return first + second;
}

async function asyncHandler(value: number): Promise<number> {
  await Promise.resolve();
  return value;
}

function* generatorHandler(value: number): Generator<number> {
  yield value;
}

async function* asyncGeneratorHandler(value: number): AsyncGenerator<number> {
  yield await Promise.resolve(value);
}

const simpleArrow = new Function('return (value => value + 1);')() as object;
const parenthesizedArrow = (value: number): number => value;
const asyncArrow = async (value: number): Promise<number> => await Promise.resolve(value);
const methodOwner = {
  methodHandler(value: number): number {
    return value;
  },
};

function awaitProperty(value: { await: number }): number {
  return value.await;
}

async function actualAwait(): Promise<void> {
  await Promise.resolve();
}

function withTryCatch(): number {
  try {
    return 1;
  } catch (error) {
    void error;
    return 0;
  }
}

interface GoldenCase {
  label: string;
  fn: object;
  name: string | null;
  profile: HandlerProfile;
}

const goldenCases: GoldenCase[] = [
  {
    label: 'función normal',
    fn: normal,
    name: 'normal',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: 'first, second',
      signature: 'function (first, second)',
    },
  },
  {
    label: 'función async',
    fn: asyncHandler,
    name: 'asyncHandler',
    profile: {
      async: true,
      await: true,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: 'value',
      signature: 'async function (value)',
    },
  },
  {
    label: 'generador',
    fn: generatorHandler,
    name: 'generatorHandler',
    profile: {
      async: false,
      await: false,
      generator: true,
      arrow: false,
      tryCatch: false,
      params: 'value',
      signature: 'function* (value)',
    },
  },
  {
    label: 'generador async',
    fn: asyncGeneratorHandler,
    name: 'asyncGeneratorHandler',
    profile: {
      async: true,
      await: true,
      generator: true,
      arrow: false,
      tryCatch: false,
      params: 'value',
      signature: 'async function* (value)',
    },
  },
  {
    label: 'flecha simple',
    fn: simpleArrow,
    name: null,
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: true,
      tryCatch: false,
      params: 'value',
      signature: 'value =>',
    },
  },
  {
    label: 'flecha parentizada',
    fn: parenthesizedArrow,
    name: 'parenthesizedArrow',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: true,
      tryCatch: false,
      params: 'value',
      signature: '(value) =>',
    },
  },
  {
    label: 'flecha async',
    fn: asyncArrow,
    name: 'asyncArrow',
    profile: {
      async: true,
      await: true,
      generator: false,
      arrow: true,
      tryCatch: false,
      params: 'value',
      signature: 'async (value) =>',
    },
  },
  {
    label: 'método',
    fn: methodOwner.methodHandler,
    name: 'methodHandler',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: 'value',
      signature: '(value)',
    },
  },
  {
    label: 'parámetros largos',
    fn: new Function(`${'a'.repeat(200)}, second`, 'return second;'),
    name: 'anonymous',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: `${'a'.repeat(160)}…`,
      signature: `function (${'a'.repeat(160)}…)`,
    },
  },
  {
    label: 'await como propiedad',
    fn: awaitProperty,
    name: 'awaitProperty',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: 'value',
      signature: 'function (value)',
    },
  },
  {
    label: 'await real',
    fn: actualAwait,
    name: 'actualAwait',
    profile: {
      async: true,
      await: true,
      generator: false,
      arrow: false,
      tryCatch: false,
      params: '',
      signature: 'async function ()',
    },
  },
  {
    label: 'try/catch',
    fn: withTryCatch,
    name: 'withTryCatch',
    profile: {
      async: false,
      await: false,
      generator: false,
      arrow: false,
      tryCatch: true,
      params: '',
      signature: 'function ()',
    },
  },
];

describe('perfiles de manejador', () => {
  it('genera el helper a partir del parser canónico', () => {
    expect(HANDLER_PROFILE_HELPER_SOURCE).toContain(
      Function.prototype.toString.call(profileFromSource),
    );
    expect(() => new Function(HANDLER_PROFILE_HELPER_SOURCE)).not.toThrow();
  });

  it.each(goldenCases)('coincide en main y en la página: $label', ({ fn, name, profile }) => {
    const source = Function.prototype.toString.call(fn);
    const constructorName = (fn as { constructor: { name: string } }).constructor.name;

    expect(profileFromSource(source, constructorName)).toEqual(profile);
    expect(profileOfHandler(fn)).toEqual({ name, source, profile });
    expect(profileHandlerCall.call(fn)).toEqual({ name, source, profile });
  });

  it('recorta el source del helper a 6000 caracteres', () => {
    const fn = new Function(`// ${'x'.repeat(6100)}\nreturn 1;`);
    const source = Function.prototype.toString.call(fn);
    const result = profileOfHandler(fn);

    expect(source.length).toBeGreaterThan(6000);
    expect(result.source).toBe(source.slice(0, 6000));
    expect(result.profile).toEqual(profileFromSource(result.source, 'Function'));
  });

  it('devuelve un perfil nulo para source vacío o nulo', () => {
    expect(profileFromSource(null)).toBeNull();
    expect(profileFromSource('')).toBeNull();
    expect(profileFromSource(' \n\t ')).toBeNull();
    expect(profileOfHandler(null)).toEqual({ name: null, source: null, profile: null });
  });

  it('conserva el tratamiento de los constructores async y generador', () => {
    const source = 'function handler(value) {}';

    expect(profileFromSource(source, 'AsyncFunction')).toMatchObject({
      async: true,
      generator: false,
      signature: 'async function (value)',
    });
    expect(profileFromSource(source, 'GeneratorFunction')).toMatchObject({
      async: false,
      generator: true,
      signature: 'function* (value)',
    });
    expect(profileFromSource(source, 'AsyncGeneratorFunction')).toMatchObject({
      async: false,
      generator: true,
      signature: 'function* (value)',
    });
  });

  it('tolera getters de nombre y constructor que lanzan', () => {
    const throwingName = function throwingName() {};
    Object.defineProperty(throwingName, 'name', {
      get() {
        throw new Error('name');
      },
    });
    const nameSource = Function.prototype.toString.call(throwingName);
    expect(profileOfHandler(throwingName)).toEqual({
      name: null,
      source: nameSource,
      profile: profileFromSource(nameSource, 'Function'),
    });

    const throwingConstructor = function throwingConstructor() {};
    Object.defineProperty(throwingConstructor, 'constructor', {
      get() {
        throw new Error('constructor');
      },
    });
    const constructorSource = Function.prototype.toString.call(throwingConstructor);
    expect(profileOfHandler(throwingConstructor)).toEqual({
      name: 'throwingConstructor',
      source: constructorSource,
      profile: profileFromSource(constructorSource, ''),
    });

    const throwingConstructorName = function throwingConstructorName() {};
    Object.defineProperty(throwingConstructorName, 'constructor', {
      value: {
        get name() {
          throw new Error('constructor.name');
        },
      },
    });
    const constructorNameSource = Function.prototype.toString.call(throwingConstructorName);
    expect(profileOfHandler(throwingConstructorName)).toEqual({
      name: 'throwingConstructorName',
      source: constructorNameSource,
      profile: profileFromSource(constructorNameSource, ''),
    });
  });

  it('devuelve source y perfil nulos cuando leer la función lanza', () => {
    expect(profileOfHandler({})).toEqual({ name: null, source: null, profile: null });
  });
});
