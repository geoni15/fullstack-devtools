import fs from 'node:fs/promises';
import path from 'node:path';
import { app, BrowserWindow, type WebContents } from 'electron';
import {
  DEFAULT_SHELL_STATE,
  SHELL_CHANNELS,
  SHELL_STATE_SCHEMA,
  WINDOW_OVERLAY_COLORS,
  type ShellPreferences,
  type ShellState,
  type ShellToolId,
  type ShellToolState,
  type ShellView,
  type UiTheme,
} from '@bdt/protocol';
import { APP_INDEX_URL } from './config';
import type { Logger } from './logger';
import { guardWebContents, hardenSession } from './security';
import { applyWindowControlsOverlay, windowFrameOptions } from './window-frame';

interface ShellSender {
  sender: WebContents;
  senderFrame: WebContents['mainFrame'] | null;
}

export interface ShellManagerOptions {
  getMainWindow(): BrowserWindow | null;
  getNativeContents?(): WebContents | null;
  preloadPath: string;
  devServerUrl: string | null;
  log: Logger;
  onNativeDetach?(id: ShellToolId): boolean | void;
  onNativeAttach?(id: ShellToolId): void;
  onNativeVisibility?(id: ShellToolId, visible: boolean): void;
  onNativeGeometry?(id: ShellToolId, state: ShellToolState): void;
  onPreferences?(preferences: ShellPreferences): void;
}

const NATIVE_TOOLS = new Set<ShellToolId>(['map', 'inspector']);

function cloneDefaultState(): ShellState {
  return structuredClone(DEFAULT_SHELL_STATE);
}

export class ShellManager {
  private state: ShellState = cloneDefaultState();
  private readonly toolWindows = new Map<ShellToolId, BrowserWindow>();
  private readonly contents = new Set<WebContents>();
  private readonly closingTools = new Set<ShellToolId>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly statePath = path.join(app.getPath('userData'), 'shell-state.json');

  constructor(private readonly options: ShellManagerOptions) {}

  async initialize(): Promise<void> {
    try {
      const raw = await fs.readFile(this.statePath, 'utf8');
      const parsed = SHELL_STATE_SCHEMA.safeParse(JSON.parse(raw));
      if (parsed.success) {
        this.state = parsed.data;
        for (const id of NATIVE_TOOLS) {
          const tool = this.state.tools[id];
          tool.detached = false;
          tool.rect = null;
        }
      }
    } catch {
      this.state = cloneDefaultState();
    }
    this.applyTheme(this.state.preferences.theme);
    this.options.onPreferences?.(this.state.preferences);
  }

  getState(): ShellState {
    return structuredClone(this.state);
  }

  broadcast(channel: string, payload?: unknown): void {
    for (const window of this.toolWindows.values()) {
      if (!window.isDestroyed()) window.webContents.send(channel, payload);
    }
    const native = this.options.getNativeContents?.();
    if (native !== null && native !== undefined && !native.isDestroyed())
      native.send(channel, payload);
  }

  sendState(contents: WebContents): void {
    if (!contents.isDestroyed()) contents.send(SHELL_CHANNELS.state, this.getState());
  }

  getToolContents(): WebContents[] {
    return [...this.toolWindows.values()]
      .filter((window) => !window.isDestroyed() && !window.webContents.isDestroyed())
      .map((window) => window.webContents);
  }

  isTrustedSender(event: ShellSender): boolean {
    if (event.senderFrame === null || event.senderFrame !== event.sender.mainFrame) return false;
    const main = this.options.getMainWindow();
    if (main !== null && !main.isDestroyed() && event.sender === main.webContents) return true;
    const native = this.options.getNativeContents?.();
    if (
      native !== null &&
      native !== undefined &&
      !native.isDestroyed() &&
      event.sender === native
    ) {
      return true;
    }
    return this.contents.has(event.sender);
  }

  async setPreferences(preferences: ShellPreferences): Promise<ShellState> {
    this.state.preferences = preferences;
    this.applyTheme(preferences.theme);
    this.options.onPreferences?.(preferences);
    this.changed();
    return this.getState();
  }

  async setTool(id: ShellToolId, state: ShellToolState): Promise<ShellState> {
    const previous = this.state.tools[id];
    this.state.tools[id] = state;
    if (state.detached !== previous.detached) {
      if (state.detached) await this.detach(id);
      else await this.attach(id);
    } else if (state.detached) {
      this.updateDetachedWindow(id, state);
    }
    if (NATIVE_TOOLS.has(id)) {
      if (!state.detached) this.options.onNativeGeometry?.(id, state);
      this.options.onNativeVisibility?.(id, !state.hidden);
    }
    this.changed();
    return this.getState();
  }

  async detach(id: ShellToolId): Promise<ShellState> {
    const tool = this.state.tools[id];
    const previousHidden = tool.hidden;
    tool.detached = true;
    tool.hidden = false;
    if (NATIVE_TOOLS.has(id)) {
      if (this.options.onNativeDetach?.(id) === false) {
        tool.detached = false;
        tool.hidden = previousHidden;
        this.changed();
        return this.getState();
      }
    } else {
      this.openToolWindow(id, tool);
    }
    this.changed();
    return this.getState();
  }

  async attach(id: ShellToolId): Promise<ShellState> {
    const tool = this.state.tools[id];
    const window = this.toolWindows.get(id);
    if (window !== undefined && !window.isDestroyed()) {
      this.closingTools.add(id);
      window.close();
      this.toolWindows.delete(id);
    }
    tool.detached = false;
    tool.rect = null;
    if (NATIVE_TOOLS.has(id)) this.options.onNativeAttach?.(id);
    this.changed();
    return this.getState();
  }

  async setView(view: ShellView): Promise<ShellState> {
    this.state.view = view;
    this.state.tools.map.hidden = view !== 'map';
    this.options.onNativeVisibility?.('map', view === 'map');
    this.changed();
    return this.getState();
  }

  handleNativeToolClosed(id: ShellToolId): void {
    if (!NATIVE_TOOLS.has(id)) return;
    const tool = this.state.tools[id];
    if (!tool.detached) return;
    tool.detached = false;
    tool.rect = null;
    if (id === 'map') tool.hidden = this.state.view !== 'map';
    this.options.onNativeVisibility?.(id, !tool.hidden);
    this.changed();
  }

  handleToolWindowClosed(id: ShellToolId): void {
    this.toolWindows.delete(id);
    this.closingTools.delete(id);
    const tool = this.state.tools[id];
    if (tool.detached) {
      tool.detached = false;
      tool.rect = null;
      this.changed();
    }
  }

  dispose(): void {
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    for (const window of this.toolWindows.values()) {
      if (!window.isDestroyed()) window.destroy();
    }
    this.toolWindows.clear();
    this.contents.clear();
  }

  private openToolWindow(id: ShellToolId, state: ShellToolState): void {
    const current = this.toolWindows.get(id);
    if (current !== undefined && !current.isDestroyed()) {
      current.show();
      current.focus();
      return;
    }
    const target = new URL(this.options.devServerUrl ?? APP_INDEX_URL);
    target.searchParams.set('tool', id);
    const window = new BrowserWindow({
      x: state.rect?.x,
      y: state.rect?.y,
      width: state.rect?.width ?? state.width,
      height: state.rect?.height ?? state.height,
      minWidth: 320,
      minHeight: 240,
      show: false,
      ...windowFrameOptions(this.state.preferences.theme),
      title: `Fullstack DevTools · ${this.toolLabel(id)}`,
      autoHideMenuBar: true,
      webPreferences: {
        preload: this.options.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    window.setMenuBarVisibility(false);
    hardenSession(window.webContents.session);
    guardWebContents(window.webContents, this.options.devServerUrl, this.options.log);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.contents.add(window.webContents);
    this.toolWindows.set(id, window);
    window.on('closed', () => {
      this.contents.delete(window.webContents);
      this.handleToolWindowClosed(id);
    });
    window.once('ready-to-show', () => window.show());
    void window.loadURL(target.toString()).catch((error: unknown) => {
      this.options.log.error('No se pudo cargar una herramienta desprendida', {
        tool: id,
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  private updateDetachedWindow(id: ShellToolId, state: ShellToolState): void {
    // Los hosts nativos los posee el controlador; actualizar el shell no debe
    // reacoplar la vista ni abrir una segunda ventana de renderer.
    if (NATIVE_TOOLS.has(id)) return;
    const window = this.toolWindows.get(id);
    if (window === undefined || window.isDestroyed()) {
      this.openToolWindow(id, state);
      return;
    }
    if (state.hidden) window.hide();
    else {
      window.show();
      window.focus();
    }
    if (state.rect !== null) {
      window.setBounds({
        x: state.rect.x,
        y: state.rect.y,
        width: state.rect.width,
        height: state.rect.height,
      });
    }
  }

  private applyTheme(theme: UiTheme): void {
    const main = this.options.getMainWindow();
    if (main !== null && !main.isDestroyed()) {
      main.setBackgroundColor(WINDOW_OVERLAY_COLORS[theme].color);
      applyWindowControlsOverlay(main, theme);
    }
    for (const window of this.toolWindows.values()) {
      if (!window.isDestroyed()) {
        window.setBackgroundColor(WINDOW_OVERLAY_COLORS[theme].color);
        applyWindowControlsOverlay(window, theme);
      }
    }
  }

  private changed(): void {
    const payload = this.getState();
    const main = this.options.getMainWindow();
    if (main !== null && !main.isDestroyed()) {
      main.webContents.send(SHELL_CHANNELS.state, payload);
    }
    for (const window of this.toolWindows.values()) {
      if (!window.isDestroyed()) window.webContents.send(SHELL_CHANNELS.state, payload);
    }
    const native = this.options.getNativeContents?.();
    if (native !== null && native !== undefined && !native.isDestroyed()) {
      native.send(SHELL_CHANNELS.state, payload);
    }
    if (this.saveTimer !== null) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save().catch((error: unknown) => {
        this.options.log.error('No se pudo guardar el estado de la ventana', {
          message: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
        });
      });
    }, 180);
  }

  private async save(): Promise<void> {
    const persisted = structuredClone(this.state);
    for (const id of NATIVE_TOOLS) {
      persisted.tools[id].detached = false;
      persisted.tools[id].rect = null;
    }
    await fs.writeFile(this.statePath, JSON.stringify(persisted, null, 2), 'utf8');
  }

  private toolLabel(id: ShellToolId): string {
    const labels: Record<ShellToolId, string> = {
      explorer: 'Explorador',
      inspector: 'Inspector',
      console: 'Consola',
      map: 'Mapa',
      'map-traces': 'Interacciones',
      'map-detail': 'Detalle del mapa',
    };
    return labels[id];
  }
}
