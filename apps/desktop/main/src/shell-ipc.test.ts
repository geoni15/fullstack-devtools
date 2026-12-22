import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BdtError, ERROR_CODES, SHELL_CHANNELS } from '@bdt/protocol';
import type { IpcMainInvokeEvent } from 'electron';
import { registerShellIpc } from './shell-ipc';
import type { Logger } from './logger';
import type { ShellManager } from './shell';

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (event: IpcMainInvokeEvent, payload: unknown) => unknown>(),
}));

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(
      (channel: string, handler: (event: IpcMainInvokeEvent, payload: unknown) => unknown) => {
        mocks.handlers.set(channel, handler);
      },
    ),
  },
}));

const preferences = {
  theme: 'dark',
  provenanceActivation: 'shift',
  provenanceOverlay: 'both',
} as const;

function setup(error: unknown): { shell: ShellManager; logger: Logger } {
  const shell = {
    isTrustedSender: vi.fn(() => true),
    setPreferences: vi.fn(async () => {
      throw error;
    }),
  } as unknown as ShellManager;
  const logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  } satisfies Logger;
  registerShellIpc(shell, logger);
  return { shell, logger };
}

function invokeSetPreferences(payload: unknown): unknown {
  const handler = mocks.handlers.get(SHELL_CHANNELS.setPreferences);
  if (handler === undefined) throw new Error('El canal del shell no está registrado.');
  return handler({} as IpcMainInvokeEvent, payload);
}

describe('shell-ipc', () => {
  beforeEach(() => {
    mocks.handlers.clear();
  });

  it('registra el detalle interno y devuelve un error genérico', async () => {
    const { logger } = setup(new Error('C:\\ruta\\interna\\sensible'));

    await expect(invokeSetPreferences(preferences)).resolves.toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.INTERNAL,
        message: 'Error interno del programa. Revisa el registro del proceso principal.',
      },
    });
    expect(logger.error).toHaveBeenCalledWith('Fallo en una orden del shell', {
      message: 'C:\\ruta\\interna\\sensible',
    });
  });

  it('conserva el contrato de los errores BdtError', async () => {
    setup(new BdtError(ERROR_CODES.IPC_INVALID_PAYLOAD, 'Preferencias inválidas.'));

    await expect(invokeSetPreferences(preferences)).resolves.toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.IPC_INVALID_PAYLOAD,
        message: 'Preferencias inválidas.',
      },
    });
  });

  it('rechaza payloads estrictos antes de invocar el shell', async () => {
    const { shell } = setup(new Error('no debe ejecutarse'));

    await expect(invokeSetPreferences({ ...preferences, extra: true })).resolves.toEqual({
      ok: false,
      error: {
        code: ERROR_CODES.IPC_INVALID_PAYLOAD,
        message: 'Petición IPC inválida.',
      },
    });
    expect(shell.setPreferences).not.toHaveBeenCalled();
  });
});
