import { describe, expect, it, vi } from 'vitest';
import type { WebContents } from 'electron';
import { BdtError, ERROR_CODES } from '@bdt/protocol';
import { MapToolBridge } from './map-tool-bridge';
import type { WorkspaceService } from './workspace';

function sender(): WebContents {
  return {
    isDestroyed: vi.fn(() => false),
    once: vi.fn(),
    send: vi.fn(),
  } as unknown as WebContents;
}

function setup(
  saveFile: WorkspaceService['saveFile'],
  readFile: WorkspaceService['readFile'] = vi.fn(() => ({
    path: 'src/app.ts',
    size: 8,
    content: 'original',
    mtimeMs: 100,
  })),
): {
  bridge: MapToolBridge;
  consumer: WebContents;
} {
  const consumer = sender();
  const workspace = {
    readFile,
    saveFile,
  } as unknown as WorkspaceService;
  const bridge = new MapToolBridge({
    workspace,
    isTrusted: () => true,
    getConsumers: () => [consumer],
    getMapContents: () => null,
    revealCode: (location) => location,
    highlightNode: vi.fn(),
    onCodeDirty: vi.fn(),
  });
  expect(bridge.register(consumer)).toEqual({ ok: true, value: undefined });
  return { bridge, consumer };
}

describe('MapToolBridge conflictos de edición', () => {
  it('devuelve FILE_CONFLICT cuando falla el guardado por mtime', async () => {
    const saveFile = vi.fn(async () => {
      throw new BdtError(ERROR_CODES.FILE_CONFLICT, 'Conflicto de escritura.');
    });
    const { bridge, consumer } = setup(saveFile);
    expect(
      await bridge.command(consumer, { type: 'load-code', path: 'src/app.ts', revealLine: null }),
    ).toEqual({
      ok: true,
      value: undefined,
    });
    await bridge.command(consumer, { type: 'input-code', path: 'src/app.ts', value: 'editado' });

    const result = await bridge.command(consumer, { type: 'save-code', path: 'src/app.ts' });

    expect(result).toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.FILE_CONFLICT,
        message: 'El archivo cambió en disco. Recarga o guarda encima.',
      },
    });
    expect(bridge.getState().codeBuffers['src/app.ts']).toMatchObject({
      dirty: true,
      conflict: true,
      error: 'El archivo cambió en disco. Recarga o guarda encima.',
    });
  });

  it('no vuelve a escribir cuando ya existe un conflicto sin resolver', async () => {
    const saveFile = vi.fn(async () => ({ path: 'src/app.ts', size: 8, mtimeMs: 200 }));
    const { bridge, consumer } = setup(saveFile);
    await bridge.command(consumer, { type: 'load-code', path: 'src/app.ts', revealLine: null });
    await bridge.command(consumer, { type: 'input-code', path: 'src/app.ts', value: 'editado' });
    vi.mocked(saveFile).mockRejectedValueOnce(
      new BdtError(ERROR_CODES.FILE_CONFLICT, 'Conflicto de escritura.'),
    );
    await bridge.command(consumer, { type: 'save-code', path: 'src/app.ts' });

    const retry = await bridge.command(consumer, { type: 'save-code', path: 'src/app.ts' });

    expect(retry.ok).toBe(false);
    expect(saveFile).toHaveBeenCalledTimes(1);
  });

  it.each([
    {
      label: 'un conflicto',
      error: new BdtError(ERROR_CODES.FILE_CONFLICT, 'Conflicto de escritura.'),
      conflict: true,
    },
    { label: 'otro error de guardado', error: new Error('fallo interno'), conflict: false },
  ])(
    'no recarga ni pierde la edición al reabrir Código tras $label',
    async ({ error, conflict }) => {
      const readFile = vi.fn(() => ({
        path: 'src/app.ts',
        size: 8,
        content: 'original',
        mtimeMs: 100,
      }));
      const saveFile = vi.fn(async () => {
        throw error;
      });
      const { bridge, consumer } = setup(saveFile, readFile);
      await bridge.command(consumer, { type: 'load-code', path: 'src/app.ts', revealLine: null });
      await bridge.command(consumer, { type: 'input-code', path: 'src/app.ts', value: 'editado' });
      await bridge.command(consumer, { type: 'save-code', path: 'src/app.ts' });

      await bridge.command(consumer, { type: 'load-code', path: 'src/app.ts', revealLine: null });

      expect(readFile).toHaveBeenCalledTimes(1);
      expect(bridge.getState().codeBuffers['src/app.ts']).toMatchObject({
        text: 'editado',
        dirty: true,
        conflict,
      });
    },
  );

  it('oculta detalles de errores internos desconocidos', async () => {
    const saveFile = vi.fn(async () => {
      throw new Error('ruta interna sensible');
    });
    const { bridge, consumer } = setup(saveFile);
    await bridge.command(consumer, { type: 'load-code', path: 'src/app.ts', revealLine: null });
    await bridge.command(consumer, { type: 'input-code', path: 'src/app.ts', value: 'editado' });

    const result = await bridge.command(consumer, { type: 'save-code', path: 'src/app.ts' });

    expect(result).toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.INTERNAL,
        message: 'Error interno del programa. Revisa el registro del proceso principal.',
      },
    });
    expect(bridge.getState().codeBuffers['src/app.ts']?.error).toBe(
      'No se pudo guardar el archivo.',
    );
  });

  it('también oculta detalles internos desconocidos al cargar', async () => {
    const { bridge, consumer } = setup(
      vi.fn(),
      vi.fn(() => {
        throw new Error('ruta interna sensible');
      }),
    );

    expect(
      await bridge.command(consumer, {
        type: 'load-code',
        path: 'src/app.ts',
        revealLine: null,
      }),
    ).toEqual({ ok: true, value: undefined });
    expect(bridge.getState().codeBuffers['src/app.ts']?.error).toBe('No se pudo leer el archivo.');
  });
});
