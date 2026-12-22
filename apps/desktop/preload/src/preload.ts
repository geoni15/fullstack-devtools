import { contextBridge, ipcRenderer } from 'electron';
import {
  BROWSER_PANEL_CHANNELS,
  IPC_CHANNELS,
  MAP_TOOL_CHANNELS,
  SHELL_CHANNELS,
  type BdtApi,
  type BrowserBounds,
  type BrowserEvent,
  type BrowserSnapshot,
  type BrowserState,
  type BrowserTargetsRequest,
  type CodeLocation,
  type CodeLocationRequest,
  type FileContent,
  type FileSaveRequest,
  type FileSaveResult,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type IpcResult,
  type MapToolCommand,
  type MapToolState,
  type ProjectSetupDetection,
  type SecurityScanReport,
  type ShellPreferences,
  type ShellState,
  type ShellToolId,
  type ShellToolState,
  type ShellView,
  type StoredLaunchSetup,
  type WorkspaceSnapshot,
} from '@bdt/protocol';

function validateListener(listener: unknown): void {
  if (typeof listener !== 'function') {
    throw new TypeError('El listener debe ser una función.');
  }
}

function subscribeToPayload<T>(channel: string): (listener: (payload: T) => void) => () => void {
  return (listener) => {
    validateListener(listener);
    const handler = (_event: unknown, payload: T): void => {
      listener(payload);
    };
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  };
}

function subscribeWithoutPayload(channel: string): (listener: () => void) => () => void {
  return (listener) => {
    validateListener(listener);
    const handler = (): void => {
      listener();
    };
    ipcRenderer.on(channel, handler);
    return () => {
      ipcRenderer.removeListener(channel, handler);
    };
  };
}

const onRevealLocation = subscribeToPayload<CodeLocation>(IPC_CHANNELS.revealLocation);
const onWorkspaceChanged = subscribeWithoutPayload(IPC_CHANNELS.workspaceChanged);
const onBrowserEvent = subscribeToPayload<BrowserEvent>(IPC_CHANNELS.browserEvent);
const onShellState = subscribeToPayload<ShellState>(SHELL_CHANNELS.state);
const onShellToolClosed = subscribeToPayload<ShellToolId>(SHELL_CHANNELS.toolClosed);
const onMapData = subscribeToPayload<FlowMapState>(BROWSER_PANEL_CHANNELS.mapData);
const onMapJsonData = subscribeToPayload<FlowJsonState>(BROWSER_PANEL_CHANNELS.jsonData);
const onMapRequestData = subscribeToPayload<FlowRequestState>(BROWSER_PANEL_CHANNELS.requestData);
const onMapToolState = subscribeToPayload<MapToolState>(MAP_TOOL_CHANNELS.state);

const api: BdtApi = {
  getMcpEnabled: () => ipcRenderer.invoke(IPC_CHANNELS.mcpState) as Promise<IpcResult<boolean>>,
  setMcpEnabled: (enabled) =>
    ipcRenderer.invoke(IPC_CHANNELS.mcpSetEnabled, { enabled }) as Promise<IpcResult<boolean>>,
  onMcpEnabled: subscribeToPayload<boolean>(IPC_CHANNELS.mcpEnabled),
  onMcpActivity: subscribeToPayload<string>(IPC_CHANNELS.mcpActivity),
  openWorkspace: () =>
    ipcRenderer.invoke(IPC_CHANNELS.openWorkspace) as Promise<IpcResult<WorkspaceSnapshot | null>>,
  getState: () =>
    ipcRenderer.invoke(IPC_CHANNELS.getState) as Promise<IpcResult<WorkspaceSnapshot | null>>,
  readFile: (filePath: string) =>
    ipcRenderer.invoke(IPC_CHANNELS.readFile, { path: filePath }) as Promise<
      IpcResult<FileContent>
    >,
  saveFile: (request: FileSaveRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.saveFile, request) as Promise<IpcResult<FileSaveResult>>,
  revealCode: (location: CodeLocationRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.revealCode, location) as Promise<
      IpcResult<CodeLocation | null>
    >,
  onRevealLocation,
  detectProjectSetup: () =>
    ipcRenderer.invoke(IPC_CHANNELS.detectProjectSetup) as Promise<
      IpcResult<ProjectSetupDetection | null>
    >,
  loadStoredSetup: () =>
    ipcRenderer.invoke(IPC_CHANNELS.loadStoredSetup) as Promise<
      IpcResult<StoredLaunchSetup | null>
    >,
  saveStoredSetup: (setup: StoredLaunchSetup) =>
    ipcRenderer.invoke(IPC_CHANNELS.saveStoredSetup, setup) as Promise<IpcResult<void>>,
  onWorkspaceChanged,
  configureBrowser: (targets: BrowserTargetsRequest) =>
    ipcRenderer.invoke(IPC_CHANNELS.browserConfigure, targets) as Promise<
      IpcResult<BrowserSnapshot>
    >,
  disconnectBrowser: () =>
    ipcRenderer.invoke(IPC_CHANNELS.browserDisconnect) as Promise<IpcResult<BrowserState>>,
  reloadBrowser: () => ipcRenderer.invoke(IPC_CHANNELS.browserReload) as Promise<IpcResult<void>>,
  setBrowserBounds: (bounds: BrowserBounds) =>
    ipcRenderer.invoke(IPC_CHANNELS.browserBounds, bounds) as Promise<IpcResult<void>>,
  setMapBounds: (bounds: BrowserBounds) =>
    ipcRenderer.invoke(IPC_CHANNELS.mapBounds, bounds) as Promise<IpcResult<void>>,
  setBrowserInspection: (enabled: boolean) =>
    ipcRenderer.invoke(IPC_CHANNELS.browserSetInspection, { enabled }) as Promise<
      IpcResult<BrowserState>
    >,
  focusBrowserWindow: () =>
    ipcRenderer.invoke(IPC_CHANNELS.browserFocus) as Promise<IpcResult<void>>,
  getBrowserSnapshot: () =>
    ipcRenderer.invoke(IPC_CHANNELS.browserSnapshot) as Promise<IpcResult<BrowserSnapshot>>,
  clearBrowserRequests: () =>
    ipcRenderer.invoke(IPC_CHANNELS.browserClearRequests) as Promise<IpcResult<BrowserState>>,
  scanBrowserSecurity: () =>
    ipcRenderer.invoke(IPC_CHANNELS.browserSecurityScan) as Promise<IpcResult<SecurityScanReport>>,
  onBrowserEvent,
  getShellState: () =>
    ipcRenderer.invoke(SHELL_CHANNELS.getState) as Promise<IpcResult<ShellState>>,
  setShellPreferences: (preferences: ShellPreferences) =>
    ipcRenderer.invoke(SHELL_CHANNELS.setPreferences, preferences) as Promise<
      IpcResult<ShellState>
    >,
  setShellTool: (id: ShellToolId, state: ShellToolState) =>
    ipcRenderer.invoke(SHELL_CHANNELS.setTool, { id, state }) as Promise<IpcResult<ShellState>>,
  detachShellTool: (id: ShellToolId) =>
    ipcRenderer.invoke(SHELL_CHANNELS.detach, id) as Promise<IpcResult<ShellState>>,
  attachShellTool: (id: ShellToolId) =>
    ipcRenderer.invoke(SHELL_CHANNELS.attach, id) as Promise<IpcResult<ShellState>>,
  setShellView: (view: ShellView) =>
    ipcRenderer.invoke(SHELL_CHANNELS.setView, view) as Promise<IpcResult<ShellState>>,
  onShellState,
  onShellToolClosed,
  onMapData,
  onMapJsonData,
  onMapRequestData,
  readyMapTools: () =>
    ipcRenderer.invoke(MAP_TOOL_CHANNELS.ready) as Promise<IpcResult<void>>,
  sendMapToolCommand: (command: MapToolCommand) =>
    ipcRenderer.invoke(MAP_TOOL_CHANNELS.command, command) as Promise<IpcResult<void>>,
  onMapToolState,
};

contextBridge.exposeInMainWorld('bdt', Object.freeze(api));
