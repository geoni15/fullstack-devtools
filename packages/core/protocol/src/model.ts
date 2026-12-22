import type {
  BrowserBounds,
  BrowserEvent,
  BrowserMode,
  BrowserSnapshot,
  BrowserState,
  BrowserTargetsRequest,
  ProjectSetupDetection,
  SecurityScanReport,
} from './browser';
import type { FlowJsonState, FlowMapState, FlowRequestState } from './flow';
import type {
  ShellPreferences,
  ShellState,
  ShellToolId,
  ShellToolState,
  ShellView,
} from './shell';
import type { MapToolCommand, MapToolState } from './map-tools';

export interface IpcError {
  code: string;
  message: string;
}

export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: IpcError };

export interface WorkspaceInfo {
  id: string;
  name: string;
  rootPath: string;
}

export interface FileNode {
  name: string;
  path: string;
  kind: 'file' | 'dir';
  children?: FileNode[];
}

export interface TreeStats {
  files: number;
  dirs: number;
  truncated: boolean;
}

export interface WorkspaceSnapshot {
  workspace: WorkspaceInfo;
  tree: FileNode;
  stats: TreeStats;
  watcher: 'active' | 'inactive';
}

export interface FileReadRequest {
  path: string;
}

export interface FileContent {
  path: string;
  size: number;
  content: string;
  mtimeMs: number;
}

export interface FileSaveRequest {
  path: string;
  content: string;
  baseMtimeMs: number;
}

export interface FileSaveResult {
  path: string;
  size: number;
  mtimeMs: number;
}

export interface CodeLocationRequest {
  path: string;
  line: number;
  endLine?: number | null;
}

export interface CodeLocation {
  path: string;
  line: number;
  endLine: number | null;
}

export interface StoredLaunchSetup {
  frontendBase: string;
  frontendPort: string;
  frontendCommand: string;
  frontendCwd: string;
  backendBase: string;
  backendPort: string;
  backendCommand: string;
  backendCwd: string;
  inspectorPort: string;
  mode: BrowserMode;
}

export interface BdtApi {
  getMcpEnabled(): Promise<IpcResult<boolean>>;
  setMcpEnabled(enabled: boolean): Promise<IpcResult<boolean>>;
  onMcpEnabled(listener: (enabled: boolean) => void): () => void;
  onMcpActivity(listener: (activity: string) => void): () => void;
  openWorkspace(): Promise<IpcResult<WorkspaceSnapshot | null>>;
  getState(): Promise<IpcResult<WorkspaceSnapshot | null>>;
  readFile(path: string): Promise<IpcResult<FileContent>>;
  saveFile(request: FileSaveRequest): Promise<IpcResult<FileSaveResult>>;
  revealCode(location: CodeLocationRequest): Promise<IpcResult<CodeLocation | null>>;
  onRevealLocation(listener: (location: CodeLocation) => void): () => void;
  onWorkspaceChanged(listener: () => void): () => void;
  detectProjectSetup(): Promise<IpcResult<ProjectSetupDetection | null>>;
  loadStoredSetup(): Promise<IpcResult<StoredLaunchSetup | null>>;
  saveStoredSetup(setup: StoredLaunchSetup): Promise<IpcResult<void>>;
  configureBrowser(targets: BrowserTargetsRequest): Promise<IpcResult<BrowserSnapshot>>;
  disconnectBrowser(): Promise<IpcResult<BrowserState>>;
  reloadBrowser(): Promise<IpcResult<void>>;
  setBrowserBounds(bounds: BrowserBounds): Promise<IpcResult<void>>;
  setMapBounds(bounds: BrowserBounds): Promise<IpcResult<void>>;
  setBrowserInspection(enabled: boolean): Promise<IpcResult<BrowserState>>;
  focusBrowserWindow(): Promise<IpcResult<void>>;
  getBrowserSnapshot(): Promise<IpcResult<BrowserSnapshot>>;
  clearBrowserRequests(): Promise<IpcResult<BrowserState>>;
  scanBrowserSecurity(): Promise<IpcResult<SecurityScanReport>>;
  onBrowserEvent(listener: (event: BrowserEvent) => void): () => void;
  getShellState(): Promise<IpcResult<ShellState>>;
  setShellPreferences(preferences: ShellPreferences): Promise<IpcResult<ShellState>>;
  setShellTool(id: ShellToolId, state: ShellToolState): Promise<IpcResult<ShellState>>;
  detachShellTool(id: ShellToolId): Promise<IpcResult<ShellState>>;
  attachShellTool(id: ShellToolId): Promise<IpcResult<ShellState>>;
  setShellView(view: ShellView): Promise<IpcResult<ShellState>>;
  onShellState(listener: (state: ShellState) => void): () => void;
  onShellToolClosed(listener: (id: ShellToolId) => void): () => void;
  onMapData(listener: (state: FlowMapState) => void): () => void;
  onMapJsonData(listener: (state: FlowJsonState) => void): () => void;
  onMapRequestData(listener: (state: FlowRequestState) => void): () => void;
  readyMapTools(): Promise<IpcResult<void>>;
  sendMapToolCommand(command: MapToolCommand): Promise<IpcResult<void>>;
  onMapToolState(listener: (state: MapToolState) => void): () => void;
}
