import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu } from 'electron';
import {
  IPC_CHANNELS,
  MCP_SET_ENABLED_SCHEMA,
  NO_PAYLOAD_SCHEMA,
  ipcFailure,
  ipcInvalidPayload,
  ipcUnauthorized,
  type CodeLocation,
  type CodeLocationRequest,
  type ShellToolId,
  type ShellToolState,
} from '@bdt/protocol';
import { BrowserController } from './browser/controller';
import { registerBrowserWindowIpc } from './browser/chrome-ipc';
import { normalizeCodeLocation } from './code-location';
import { registerAppProtocol, registerAppScheme } from './app-protocol';
import { APP_INDEX_URL, DEV_SERVER_URL } from './config';
import { isTrustedSender, registerIpcHandlers } from './ipc';
import { LaunchSettingsStore } from './launch-settings';
import { createLogger } from './logger';
import { createMainWindow, type MainWindowOptions } from './window';
import { WorkspaceService } from './workspace';
import { ShellManager } from './shell';
import { registerShellIpc } from './shell-ipc';
import { MapToolBridge } from './map-tool-bridge';
import { DesktopObservations } from './mcp/observations';
import { DesktopMcpSession } from './mcp/session';

const log = createLogger('main');

registerAppScheme();

function resolveDevServerUrl(): string | null {
  const raw = process.env.VITE_DEV_SERVER_URL;
  if (raw === undefined || raw === '') {
    return null;
  }
  if (raw !== DEV_SERVER_URL) {
    throw new Error(
      `VITE_DEV_SERVER_URL no permitida: ${raw}. Solo se admite ${DEV_SERVER_URL} en desarrollo.`,
    );
  }
  return raw;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let mainWindow: BrowserWindow | null = null;
  let mainWindowOptions: MainWindowOptions | null = null;

  const browserHolder: { current: BrowserController | null } = { current: null };
  const launchSettings = new LaunchSettingsStore(createLogger('launch-settings'));
  let shell: ShellManager | null = null;
  const workspace = new WorkspaceService((changes) => {
    const window = mainWindow;
    if (window !== null && !window.isDestroyed()) {
      window.webContents.send(IPC_CHANNELS.workspaceChanged, {});
    }
    shell?.broadcast(IPC_CHANNELS.workspaceChanged, {});
    browserHolder.current?.handleWorkspaceChanged(changes);
  });

  const revealCode = (request: CodeLocationRequest): CodeLocation | null => {
    const location = normalizeCodeLocation(workspace.getRootPath(), request);
    if (location === null) {
      return null;
    }
    const window = mainWindow;
    if (window === null || window.isDestroyed()) {
      return null;
    }
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
    window.webContents.send(IPC_CHANNELS.revealLocation, location);
    return location;
  };

  const mapTools = new MapToolBridge({
    workspace,
    isTrusted: (event) =>
      browserHolder.current?.isMapSender(event.sender) === true || shell?.isTrustedSender(event) === true,
    getConsumers: () => {
      const consumers = shell?.getToolContents() ?? [];
      if (mainWindow !== null && !mainWindow.isDestroyed()) consumers.push(mainWindow.webContents);
      return consumers;
    },
    getMapContents: () => browserHolder.current?.mapWebContents() ?? null,
    revealCode,
    highlightNode: (nodeId) => browserHolder.current?.highlightNode(nodeId),
    onCodeDirty: (paths) => browserHolder.current?.setMapDirtyPaths(paths),
  });

  const browser = new BrowserController(() => mainWindow, createLogger('browser'), {
    getWorkspaceRoot: () => workspace.getRootPath(),
    getWorkspaceFiles: () => workspace.getFilePaths(),
    revealCode,
    chromePreloadPath: fileURLToPath(new URL('../preload/browser-chrome.cjs', import.meta.url)),
    panelPreloadPath: fileURLToPath(new URL('../preload/inspection-panel.cjs', import.meta.url)),
    unifiedPreloadPath: fileURLToPath(new URL('../preload/unified.cjs', import.meta.url)),
    broadcastBrowserEvent: (event) => shell?.broadcast(IPC_CHANNELS.browserEvent, event),
    setShellView: (view) => {
      void shell?.setView(view);
    },
    setShellPreferences: (preferences) => {
      void shell?.setPreferences(preferences);
    },
    getShellState: () => shell?.getState() ?? null,
    setShellTool: (id: ShellToolId, state: ShellToolState) => shell?.setTool(id, state),
    onMapClosed: () => shell?.handleNativeToolClosed('map'),
    onInspectorClosed: () => shell?.handleNativeToolClosed('inspector'),
    onMapReady: (sender) => shell?.sendState(sender),
    mapTools,
  });
  browserHolder.current = browser;
  const desktopShell = new ShellManager({
    getMainWindow: () => mainWindow,
    getNativeContents: () => browserHolder.current?.mapWebContents() ?? null,
    preloadPath: fileURLToPath(new URL('../preload/preload.cjs', import.meta.url)),
    devServerUrl: process.env.VITE_DEV_SERVER_URL === DEV_SERVER_URL ? DEV_SERVER_URL : null,
    log: createLogger('shell'),
    onNativeDetach: (id) => {
      if (id === 'map') return browser.detachMap();
      if (id === 'inspector') browser.detachInspector();
    },
    onNativeAttach: (id) => {
      if (id === 'map') browser.attachMap();
      else if (id === 'inspector') browser.attachInspector();
    },
    onNativeVisibility: (id, visible) => {
      if (id === 'map') {
        if (visible) browser.showMapEmbedded();
        else browser.hideMapEmbedded();
      } else if (id === 'inspector') {
        browser.setInspectorVisible(visible);
      }
    },
    onNativeGeometry: (id, state) => {
      if (id === 'inspector') browser.setInspectorWidth(state.width);
    },
    onPreferences: (preferences) => browser.setPreferences(preferences),
  });
  shell = desktopShell;
  const observations = new DesktopObservations(browser, workspace, mapTools, desktopShell, (activity) => {
    if (mainWindow !== null && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.mcpActivity, activity);
    }
  }, async (nodeId) => {
    if (desktopShell.getState().view !== 'map') await desktopShell.setView('map');
    const state = desktopShell.getState();
    if (state.tools['map-detail'].hidden) {
      await desktopShell.setTool('map-detail', { ...state.tools['map-detail'], hidden: false });
    }
    if (!desktopShell.getState().tools.map.detached && mainWindow !== null && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
    browser.showMapEmbedded();
    if (nodeId !== undefined) mapTools.focusObservedNode(nodeId);
  }, async () => {
    if (desktopShell.getState().view !== 'app') await desktopShell.setView('app');
    if (browser.getState().config?.mode === 'window') {
      browser.focusBrowserWindow();
    } else if (mainWindow !== null && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  const mcp = new DesktopMcpSession((message, isActive) => observations.dispatch(message, isActive));
  let mcpClosing = false;
  let mcpClosed = false;
  const setMcpEnabled = async (enabled: boolean): Promise<boolean> => {
    const value = await mcp.setEnabled(enabled);
    if (mainWindow !== null && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(IPC_CHANNELS.mcpEnabled, value);
    }
    return value;
  };

  ipcMain.handle(IPC_CHANNELS.mcpState, (event, payload: unknown) => {
    if (!isTrustedSender(event, mainWindow)) return ipcUnauthorized();
    if (!NO_PAYLOAD_SCHEMA.safeParse(payload).success) return ipcInvalidPayload();
    return { ok: true, value: mcp.enabled };
  });
  ipcMain.handle(IPC_CHANNELS.mcpSetEnabled, async (event, payload: unknown) => {
    if (!isTrustedSender(event, mainWindow)) return ipcUnauthorized();
    const parsed = MCP_SET_ENABLED_SCHEMA.safeParse(payload);
    if (!parsed.success) return ipcInvalidPayload();
    try {
      return { ok: true, value: await setMcpEnabled(parsed.data.enabled) };
    } catch (error) {
      return ipcFailure(error);
    }
  });

  const guardMainWindowClose = (window: BrowserWindow): void => {
    window.on('close', (event) => {
      const closed = browser.requestWindowClose(() => {
        if (!window.isDestroyed()) window.close();
      });
      if (!closed) event.preventDefault();
    });
  };

  app.on('second-instance', () => {
    if (mainWindow === null) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  app.on('web-contents-created', (_event, contents) => {
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });
  });

  app
    .whenReady()
    .then(async () => {
      Menu.setApplicationMenu(null);

      const devServerUrl = resolveDevServerUrl();
      const preloadPath = fileURLToPath(new URL('../preload/preload.cjs', import.meta.url));
      const rendererDir = fileURLToPath(new URL('../renderer', import.meta.url));

      registerAppProtocol(rendererDir);
      await shell?.initialize();
      if (shell !== null) registerShellIpc(shell, createLogger('shell-ipc'));
      registerIpcHandlers({
        getMainWindow: () => mainWindow,
        workspace,
        browser,
        launchSettings,
        revealCode,
        shell,
        mapTools,
        logger: createLogger('ipc'),
      });
      registerBrowserWindowIpc(browser, createLogger('browser-window'), revealCode);

      mainWindowOptions = { preloadPath, devServerUrl, log };
      mainWindow = createMainWindow(mainWindowOptions);
      guardMainWindowClose(mainWindow);
      if (shell !== null) void shell.setPreferences(shell.getState().preferences);
      mainWindow.on('closed', () => {
        browser.handleWindowClosed();
        mainWindow = null;
      });

      const restoreWorkspace = launchSettings.getLastWorkspace().then(async (root) => {
        if (root === null || workspace.getSnapshot() !== null) return;
        try {
          await workspace.open(root);
          log.info('Último espacio de trabajo reabierto', { root });
        } catch (error) {
          log.warn('No se pudo reabrir el último espacio de trabajo', {
            root,
            message: error instanceof Error ? error.message : String(error),
          });
          await launchSettings.setLastWorkspace(null);
        }
      });
      if (process.argv.includes('--bdt-mcp')) {
        void restoreWorkspace.then(() => mcpClosing ? undefined : setMcpEnabled(true)).catch(() => {
          log.warn('No se pudo habilitar el acceso local del MCP.');
        });
      }

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length !== 0 || mainWindowOptions === null) {
          return;
        }
        mainWindow = createMainWindow(mainWindowOptions);
        guardMainWindowClose(mainWindow);
        mainWindow.on('closed', () => {
          browser.handleWindowClosed();
          mainWindow = null;
        });
      });

      log.info('Aplicación iniciada', {
        mode: devServerUrl === null ? 'produccion' : 'desarrollo',
        target: devServerUrl ?? APP_INDEX_URL,
      });
    })
    .catch((error: unknown) => {
      log.error('Fallo al iniciar la aplicación', {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      app.quit();
    });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', (event) => {
    if (!browser.requestQuit(() => app.quit())) {
      event.preventDefault();
      return;
    }
    if (!mcpClosed) {
      event.preventDefault();
      if (!mcpClosing) {
        mcpClosing = true;
        void mcp.setEnabled(false).catch(() => undefined).finally(() => {
          mcpClosed = true;
          app.quit();
        });
      }
      return;
    }
    shell?.dispose();
    browser.dispose();
    workspace.dispose();
  });
}
