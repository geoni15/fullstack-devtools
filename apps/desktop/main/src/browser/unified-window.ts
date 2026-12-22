import { BrowserWindow, WebContentsView, type WebContents } from 'electron';
import {
  BROWSER_PANEL_CHANNELS,
  DEFAULT_SHELL_STATE,
  WINDOW_OVERLAY_COLORS,
  type BrowserBounds,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type ShellPreferences,
  type UiTheme,
} from '@bdt/protocol';
import type { Logger } from '../logger';
import { hardenSession } from '../security';
import { applyWindowControlsOverlay, windowFrameOptions } from '../window-frame';
import { UNIFIED_HTML } from './ui-html';

const INSPECT_PARTITION = 'bdt-inspect';
const INSPECT_URL = `data:text/html;charset=utf-8,${encodeURIComponent(UNIFIED_HTML)}`;

export class UnifiedWindow {
  private view: WebContentsView | null = null;
  private window: BrowserWindow | null = null;
  private host: BrowserWindow | null = null;
  private bounds: BrowserBounds = { x: 0, y: 0, width: 1440, height: 960, visible: false };
  private visible = false;
  private theme: UiTheme = 'dark';
  private preferences: ShellPreferences = structuredClone(DEFAULT_SHELL_STATE.preferences);
  private ready = false;
  private state: FlowMapState | null = null;
  private jsonState: FlowJsonState | null = null;
  private requestState: FlowRequestState | null = null;
  private shiftHeld = false;
  private dirtyPaths: string[] = [];

  constructor(
    private readonly preloadPath: string,
    private readonly log: Logger,
    private readonly onClosed: () => void,
    private readonly onHostClosed: () => void = () => undefined,
  ) {}

  open(): void {
    this.ensureView();
    this.focus();
  }

  attach(window: BrowserWindow, bounds: BrowserBounds): void {
    if (window.isDestroyed()) return;
    const view = this.ensureView();
    const previousWindow = this.window;
    this.window = window;
    this.bounds = { ...bounds };

    const host = this.host;
    if (host !== null) {
      this.host = null;
      this.removeChildView(host, view);
      if (!host.isDestroyed()) host.close();
    }
    if (previousWindow !== null && previousWindow !== window && !previousWindow.isDestroyed()) {
      previousWindow.contentView.removeChildView(view);
    }
    if (!window.contentView.children.includes(view)) {
      window.contentView.addChildView(view);
    }
    this.setBounds(this.bounds);
    view.setVisible(this.visible && bounds.visible);
  }

  detach(): void {
    const view = this.ensureView();
    let host = this.host;
    if (host === null || host.isDestroyed()) {
      this.host = null;
      host = this.createHost();
    }
    const window = this.window;
    if (window !== null && !window.isDestroyed()) {
      window.contentView.removeChildView(view);
    }
    if (!host.contentView.children.includes(view)) {
      host.contentView.addChildView(view);
    }
    this.visible = true;
    this.layoutHost(host);
    view.setVisible(true);
    if (host.isMinimized()) host.restore();
    host.show();
    host.focus();
  }

  setBounds(bounds: BrowserBounds): void {
    this.bounds = { ...bounds };
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    const host = this.host;
    if (host !== null && !host.isDestroyed()) {
      this.layoutHost(host);
      return;
    }
    const window = this.window;
    if (window === null || window.isDestroyed()) return;
    view.setBounds({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
    });
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    const view = this.view;
    if (view !== null && !view.webContents.isDestroyed()) {
      view.setVisible(visible);
    }
    const host = this.host;
    if (host === null || host.isDestroyed()) return;
    if (visible) {
      if (host.isMinimized()) host.restore();
      host.show();
    } else {
      host.hide();
    }
  }

  isDetached(): boolean {
    return this.host !== null && !this.host.isDestroyed();
  }

  focus(): void {
    const host = this.host;
    if (host !== null && !host.isDestroyed()) {
      if (host.isMinimized()) host.restore();
      host.show();
      host.focus();
      return;
    }
    const window = this.window;
    if (window === null || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }

  setPreferences(preferences: ShellPreferences): void {
    this.preferences = { ...preferences };
    this.setTheme(preferences.theme);
    this.sendPreferences();
  }

  private setTheme(theme: UiTheme): void {
    this.theme = theme;
    const background = WINDOW_OVERLAY_COLORS[theme].color;
    const view = this.view;
    if (view !== null && !view.webContents.isDestroyed()) {
      view.setBackgroundColor(background);
    }
    const host = this.host;
    if (host !== null && !host.isDestroyed()) {
      host.setBackgroundColor(background);
      applyWindowControlsOverlay(host, theme);
    }
  }

  setDirtyPaths(paths: readonly string[]): void {
    this.dirtyPaths = [...paths];
  }

  close(): boolean {
    if (this.dirtyPaths.length > 0) {
      this.setVisible(true);
      this.focus();
      this.sendCloseBlocked();
      return true;
    }
    const view = this.view;
    const host = this.host;
    const window = this.window;
    if (view === null && host === null && window === null) return false;

    this.view = null;
    this.host = null;
    this.window = null;
    this.visible = false;
    this.ready = false;
    this.state = null;
    this.jsonState = null;
    this.requestState = null;
    this.shiftHeld = false;
    this.dirtyPaths = [];

    if (view !== null) {
      if (host !== null) this.removeChildView(host, view);
      if (window !== null && !window.isDestroyed()) {
        window.contentView.removeChildView(view);
      }
      if (!view.webContents.isDestroyed()) {
        try {
          view.webContents.close({ waitForBeforeUnload: false });
        } catch (error) {
          this.log.warn('No se pudo cerrar la vista del mapa', {
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
    }
    if (host !== null && !host.isDestroyed()) {
      host.close();
    }
    this.onClosed();
    return false;
  }

  isSender(sender: WebContents): boolean {
    const view = this.view;
    return view !== null && !view.webContents.isDestroyed() && sender === view.webContents;
  }

  webContents(): WebContents | null {
    const view = this.view;
    return view !== null && !view.webContents.isDestroyed() ? view.webContents : null;
  }

  handleReady(sender: WebContents): boolean {
    if (!this.isSender(sender)) return false;
    this.ready = true;
    this.sendPreferences();
    this.sendShift();
    return true;
  }

  setShiftHeld(held: boolean): void {
    if (this.shiftHeld === held) return;
    this.shiftHeld = held;
    this.sendShift();
  }

  updateState(state: FlowMapState): void {
    this.state = state;
    this.send();
  }

  updateJsonState(state: FlowJsonState): void {
    this.jsonState = state;
    this.sendJson();
  }

  updateRequestState(state: FlowRequestState): void {
    this.requestState = state;
    this.sendRequests();
  }

  private ensureView(): WebContentsView {
    const current = this.view;
    if (current !== null && !current.webContents.isDestroyed()) return current;
    if (current !== null) {
      const host = this.host;
      const window = this.window;
      if (host !== null) this.removeChildView(host, current);
      if (window !== null && !window.isDestroyed()) window.contentView.removeChildView(current);
    }
    const view = new WebContentsView({
      webPreferences: {
        partition: INSPECT_PARTITION,
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
        backgroundThrottling: false,
      },
    });
    view.setBackgroundColor(WINDOW_OVERLAY_COLORS[this.theme].color);
    view.setVisible(false);
    hardenSession(view.webContents.session);

    const contents = view.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    contents.on('will-redirect', (event) => {
      event.preventDefault();
    });
    contents.on('will-attach-webview', (event) => {
      event.preventDefault();
    });

    this.view = view;
    this.ready = false;
    void contents.loadURL(INSPECT_URL).catch((error: unknown) => {
      if (this.view !== view) return;
      this.log.warn('No se pudo cargar la vista del mapa', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
    return view;
  }

  private createHost(): BrowserWindow {
    const host = new BrowserWindow({
      width: 1440,
      height: 960,
      minWidth: 1024,
      minHeight: 640,
      show: false,
      ...windowFrameOptions(this.theme),
      title: 'Mapa de flujo · Fullstack DevTools',
      autoHideMenuBar: true,
      webPreferences: {
        partition: INSPECT_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    host.setMenuBarVisibility(false);
    hardenSession(host.webContents.session);
    host.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    host.webContents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    host.webContents.on('will-redirect', (event) => {
      event.preventDefault();
    });
    host.once('ready-to-show', () => {
      if (this.host === host && !host.isDestroyed()) host.show();
    });
    host.on('resize', () => {
      if (this.host !== host || host.isDestroyed()) return;
      const view = this.view;
      if (view !== null && !view.webContents.isDestroyed()) this.layoutHost(host);
    });
    host.on('close', () => {
      if (this.host !== host) return;
      this.host = null;
      const view = this.view;
      if (view !== null) this.removeChildView(host, view);
      const window = this.window;
      if (window !== null && !window.isDestroyed()) {
        this.attach(window, this.bounds);
      } else {
        this.setVisible(false);
      }
      this.onHostClosed();
    });
    host.on('closed', () => {
      if (this.host !== host) return;
      this.host = null;
      const window = this.window;
      const view = this.view;
      if (
        window !== null &&
        !window.isDestroyed() &&
        view !== null &&
        !view.webContents.isDestroyed()
      ) {
        this.attach(window, this.bounds);
      } else {
        this.setVisible(false);
      }
      this.onHostClosed();
    });
    this.host = host;
    return host;
  }

  private layoutHost(host: BrowserWindow): void {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed() || host.isDestroyed()) return;
    const content = host.getContentBounds();
    view.setBounds({ x: 0, y: 0, width: content.width, height: content.height });
  }

  private removeChildView(window: BrowserWindow, view: WebContentsView): void {
    if (window.isDestroyed() || !window.contentView.children.includes(view)) return;
    window.contentView.removeChildView(view);
  }

  private sendPreferences(): void {
    const view = this.view;
    if (!this.ready || view === null || view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.preferences, this.preferences);
  }

  private sendCloseBlocked(): void {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.mapCloseBlocked, this.dirtyPaths);
  }

  private sendJson(): void {
    const view = this.view;
    if (!this.ready || this.jsonState === null || view === null) return;
    if (view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.jsonData, this.jsonState);
  }

  private sendRequests(): void {
    const view = this.view;
    if (!this.ready || this.requestState === null || view === null) return;
    if (view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.requestData, this.requestState);
  }

  private sendShift(): void {
    const view = this.view;
    if (!this.ready || view === null || view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.shift, this.shiftHeld);
  }

  private send(): void {
    const view = this.view;
    if (!this.ready || this.state === null || view === null) return;
    if (view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.mapData, this.state);
  }
}
