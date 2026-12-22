import { ipcMain } from 'electron';
import {
  SHELL_CHANNELS,
  SHELL_PREFERENCES_SCHEMA,
  SHELL_TOOL_ID_SCHEMA,
  SHELL_TOOL_UPDATE_SCHEMA,
  SHELL_VIEW_SCHEMA,
  ipcFailure,
  ipcInvalidPayload,
  ipcUnauthorized,
  type IpcResult,
  type ShellState,
} from '@bdt/protocol';
import type { Logger } from './logger';
import type { ShellManager } from './shell';

function failure<T>(error: unknown, logger: Logger): IpcResult<T> {
  logger.error('Fallo en una orden del shell', {
    message: error instanceof Error ? error.message : String(error),
  });
  return ipcFailure(error);
}

export function registerShellIpc(shell: ShellManager, logger: Logger): void {
  ipcMain.handle(SHELL_CHANNELS.getState, (event, payload): IpcResult<ShellState> => {
    if (!shell.isTrustedSender(event) || payload !== undefined) return ipcUnauthorized();
    return { ok: true, value: shell.getState() };
  });

  ipcMain.handle(
    SHELL_CHANNELS.setPreferences,
    async (event, payload): Promise<IpcResult<ShellState>> => {
      if (!shell.isTrustedSender(event)) return ipcUnauthorized();
      const parsed = SHELL_PREFERENCES_SCHEMA.safeParse(payload);
      if (!parsed.success) return ipcInvalidPayload();
      try {
        return { ok: true, value: await shell.setPreferences(parsed.data) };
      } catch (error) {
        return failure(error, logger);
      }
    },
  );

  ipcMain.handle(SHELL_CHANNELS.setTool, async (event, payload): Promise<IpcResult<ShellState>> => {
    if (!shell.isTrustedSender(event)) return ipcUnauthorized();
    const parsed = SHELL_TOOL_UPDATE_SCHEMA.safeParse(payload);
    if (!parsed.success) return ipcInvalidPayload();
    try {
      return { ok: true, value: await shell.setTool(parsed.data.id, parsed.data.state) };
    } catch (error) {
      return failure(error, logger);
    }
  });

  ipcMain.handle(SHELL_CHANNELS.detach, async (event, payload): Promise<IpcResult<ShellState>> => {
    if (!shell.isTrustedSender(event)) return ipcUnauthorized();
    const parsed = SHELL_TOOL_ID_SCHEMA.safeParse(payload);
    if (!parsed.success) return ipcInvalidPayload();
    try {
      return { ok: true, value: await shell.detach(parsed.data) };
    } catch (error) {
      return failure(error, logger);
    }
  });

  ipcMain.handle(SHELL_CHANNELS.attach, async (event, payload): Promise<IpcResult<ShellState>> => {
    if (!shell.isTrustedSender(event)) return ipcUnauthorized();
    const parsed = SHELL_TOOL_ID_SCHEMA.safeParse(payload);
    if (!parsed.success) return ipcInvalidPayload();
    try {
      return { ok: true, value: await shell.attach(parsed.data) };
    } catch (error) {
      return failure(error, logger);
    }
  });

  ipcMain.handle(SHELL_CHANNELS.setView, async (event, payload): Promise<IpcResult<ShellState>> => {
    if (!shell.isTrustedSender(event)) return ipcUnauthorized();
    const parsed = SHELL_VIEW_SCHEMA.safeParse(payload);
    if (!parsed.success) return ipcInvalidPayload();
    try {
      return { ok: true, value: await shell.setView(parsed.data) };
    } catch (error) {
      return failure(error, logger);
    }
  });
}
