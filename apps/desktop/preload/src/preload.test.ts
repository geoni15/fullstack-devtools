import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BROWSER_PANEL_CHANNELS,
  IPC_CHANNELS,
  MAP_TOOL_CHANNELS,
  SHELL_CHANNELS,
  type BdtApi,
} from '@bdt/protocol';

const electron = vi.hoisted(() => ({
  ipcRenderer: {
    on: vi.fn(),
    removeListener: vi.fn(),
    invoke: vi.fn(),
    send: vi.fn(),
  },
  contextBridge: { exposeInMainWorld: vi.fn() },
}));

vi.mock('electron', () => electron);

let api: BdtApi;

beforeAll(async () => {
  vi.resetModules();
  await import('./preload');
  const exposed = electron.contextBridge.exposeInMainWorld.mock.calls[0];
  expect(exposed?.[0]).toBe('bdt');
  api = exposed?.[1] as BdtApi;
});

beforeEach(() => {
  electron.ipcRenderer.on.mockClear();
  electron.ipcRenderer.removeListener.mockClear();
});

describe('preload API', () => {
  it('expone una API congelada sin ipcRenderer y conserva sus canales', () => {
    expect(Object.isFrozen(api)).toBe(true);
    expect(api).not.toHaveProperty('ipcRenderer');
    expect(Object.keys(api).sort()).toEqual([
      'attachShellTool',
      'clearBrowserRequests',
      'configureBrowser',
      'detachShellTool',
      'detectProjectSetup',
      'disconnectBrowser',
      'focusBrowserWindow',
      'getBrowserSnapshot',
      'getShellState',
      'getState',
      'loadStoredSetup',
      'onBrowserEvent',
      'onMapData',
      'onMapJsonData',
      'onMapRequestData',
      'onMapToolState',
      'onRevealLocation',
      'onShellState',
      'onShellToolClosed',
      'onWorkspaceChanged',
      'openWorkspace',
      'readFile',
      'readyMapTools',
      'reloadBrowser',
      'revealCode',
      'saveFile',
      'saveStoredSetup',
      'scanBrowserSecurity',
      'sendMapToolCommand',
      'setBrowserBounds',
      'setBrowserInspection',
      'setMapBounds',
      'setShellPreferences',
      'setShellTool',
      'setShellView',
    ]);
  });

  it.each([
    ['onRevealLocation', IPC_CHANNELS.revealLocation],
    ['onBrowserEvent', IPC_CHANNELS.browserEvent],
    ['onShellState', SHELL_CHANNELS.state],
    ['onShellToolClosed', SHELL_CHANNELS.toolClosed],
    ['onMapData', BROWSER_PANEL_CHANNELS.mapData],
    ['onMapJsonData', BROWSER_PANEL_CHANNELS.jsonData],
    ['onMapRequestData', BROWSER_PANEL_CHANNELS.requestData],
    ['onMapToolState', MAP_TOOL_CHANNELS.state],
  ] as const)('%s entrega solo el payload y permite darse de baja', (method, channel) => {
    const listener = vi.fn();
    const unsubscribe = api[method](listener);
    expect(electron.ipcRenderer.on).toHaveBeenCalledWith(channel, expect.any(Function));
    const handler = electron.ipcRenderer.on.mock.calls[0]?.[1] as (
      event: unknown,
      payload: unknown,
    ) => void;
    const payload = { id: 'payload' };
    handler({ sender: 'privado' }, payload);
    expect(listener).toHaveBeenCalledWith(payload);
    unsubscribe();
    expect(electron.ipcRenderer.removeListener).toHaveBeenCalledWith(channel, handler);
  });

  it('valida los nueve listeners con el mismo TypeError antes de registrar', () => {
    const methods = [
      'onRevealLocation',
      'onWorkspaceChanged',
      'onBrowserEvent',
      'onShellState',
      'onShellToolClosed',
      'onMapData',
      'onMapJsonData',
      'onMapRequestData',
      'onMapToolState',
    ] as const;
    for (const method of methods) {
      expect(() => api[method](null as never)).toThrow(TypeError);
      expect(() => api[method](null as never)).toThrow('El listener debe ser una función.');
    }
    expect(electron.ipcRenderer.on).not.toHaveBeenCalled();
  });

  it('la suscripción sin payload ignora el evento de Electron', () => {
    const listener = vi.fn();
    const unsubscribe = api.onWorkspaceChanged(listener);
    const handler = electron.ipcRenderer.on.mock.calls[0]?.[1] as (event: unknown) => void;
    handler({ sender: 'privado' });
    expect(listener).toHaveBeenCalledWith();
    unsubscribe();
    expect(electron.ipcRenderer.removeListener).toHaveBeenCalledWith(
      IPC_CHANNELS.workspaceChanged,
      handler,
    );
  });
});
