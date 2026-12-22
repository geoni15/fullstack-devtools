import { ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  BROWSER_CHROME_CHANNELS,
  BROWSER_PANEL_CHANNELS,
  SHELL_CHANNELS,
  type BrowserChromeState,
  type IpcResult,
  type ShellPreferences,
  type ShellState,
} from '@bdt/protocol';
import { createShellPreferencesController } from './shell-preferences';

let messageTimer: ReturnType<typeof setTimeout> | null = null;
let sessionOpen = false;
const shellPreferences = createShellPreferencesController();

let editingAddress = false;
const narrow = window.matchMedia('(max-width: 620px)');

function arrangeSession(): void {
  const items = element('session-items');
  const tip = element('tip-toggle');
  if (narrow.matches && tip.parentElement !== items) {
    if (document.activeElement === tip && !sessionOpen) element('session').focus();
    items.prepend(tip);
  }
  if (!narrow.matches && tip.parentElement === items) element('inspect').after(tip);
  if (!sessionOpen) return;
  const prev = element<HTMLButtonElement>('session-prev');
  const next = element<HTMLButtonElement>('session-next');
  const overflow = items.scrollWidth > element('session-popover').clientWidth;
  prev.hidden = next.hidden = !overflow;
  prev.disabled = items.scrollLeft <= 0;
  next.disabled = items.scrollLeft + items.clientWidth >= items.scrollWidth - 1;
}

function setSessionOpen(open: boolean): void {
  sessionOpen = open;
  element('bar').classList.toggle('is-session', open);
  const button = element<HTMLButtonElement>('session');
  button.setAttribute('aria-expanded', String(open));
  button.textContent = open ? 'Volver' : narrow.matches ? 'Más' : 'Sesión';
  button.title = open ? 'Volver al navegador' : 'Estado y acciones de la sesión';
  element('session-popover').hidden = !open;
  if (open) element('session-items').scrollLeft = 0;
  arrangeSession();
  if (!open) button.focus({ preventScroll: true });
}

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`Falta el elemento ${id} en la barra del navegador.`);
  }
  return found as T;
}

function showMessage(message: string): void {
  const node = element('message');
  node.title = message;
  node.textContent = message;
  if (messageTimer !== null) {
    clearTimeout(messageTimer);
  }
  messageTimer = setTimeout(() => {
    node.title = '';
    node.textContent = '';
    messageTimer = null;
  }, 5000);
}

function render(state: BrowserChromeState): void {
  const back = element<HTMLButtonElement>('back');
  const forward = element<HTMLButtonElement>('forward');
  const reload = element<HTMLButtonElement>('reload');
  const inspect = element<HTMLButtonElement>('inspect');
  const url = element<HTMLInputElement>('url');
  const bar = element('bar');

  back.disabled = !state.canGoBack;
  forward.disabled = !state.canGoForward;
  reload.disabled = state.loading;
  inspect.classList.toggle('is-on', state.inspectionEnabled);
  inspect.classList.toggle('is-off', !state.inspectionEnabled);
  inspect.setAttribute('aria-pressed', String(state.inspectionEnabled));
  inspect.textContent = state.inspectionEnabled ? 'Inspección activa' : 'Inspección inactiva';
  const tip = element<HTMLButtonElement>('tip-toggle');
  tip.classList.toggle('is-on', state.hoverTipPinned);
  tip.setAttribute('aria-pressed', state.hoverTipPinned ? 'true' : 'false');
  element('tip-mode').textContent = state.hoverTipPinned ? 'Siempre' : 'Solo Shift';
  bar.classList.toggle('is-loading', state.loading);
  element('loading').hidden = !state.loading;
  element('loading').textContent = 'Cargando…';

  element('session-connected').textContent = state.connected ? 'Conectada' : 'Sin sesión';
  element('session-connected').classList.toggle('is-on', state.connected);
  element('session-connected').classList.toggle('is-off', !state.connected);
  element('session-capture').textContent = state.captureActive ? 'Activa' : 'Inactiva';
  element('session-capture').classList.toggle('is-on', state.captureActive);
  element('session-capture').classList.toggle('is-off', !state.captureActive);
  element('session-frontend').textContent = state.frontendLaunched ? 'Lanzado' : 'No lanzado';
  element('session-frontend').classList.toggle('is-on', state.frontendLaunched);
  element('session-backend').textContent = state.backendLaunched ? 'Lanzado' : 'No lanzado';
  element('session-backend').classList.toggle('is-on', state.backendLaunched);
  element('session-requests').textContent = String(state.requestCount);
  element<HTMLButtonElement>('session-clear').disabled = !state.connected && state.requestCount === 0;
  element<HTMLButtonElement>('session-disconnect').disabled = !state.connected;
  element('session-panel').textContent = state.panelVisible ? 'Ocultar panel' : 'Mostrar panel';
  element('session-panel-detach').textContent = state.panelDetached ? 'Reacoplar panel' : 'Desprender panel';
  if (!editingAddress && document.activeElement !== url) {
    url.value = state.url;
  }
  url.title = state.url;
  element('message').textContent = state.message ?? '';
  element('message').title = state.message ?? '';
  if (sessionOpen) arrangeSession();
}

async function invoke(channel: string, payload?: unknown): Promise<void> {
  try {
    const result = (await ipcRenderer.invoke(channel, payload)) as IpcResult<unknown>;
    if (!result.ok) {
      showMessage(result.error.message);
    }
  } catch {
    showMessage('La operación no está disponible.');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const form = element<HTMLFormElement>('nav');
  const url = element<HTMLInputElement>('url');
  const domListeners = new AbortController();
  const { signal } = domListeners;
  const items = element('session-items');
  const refresh = (): void => {
    if (!sessionOpen) element('session').textContent = narrow.matches ? 'Más' : 'Sesión';
    arrangeSession();
  };
  refresh();
  window.addEventListener('resize', refresh, { signal });
  items.addEventListener('scroll', arrangeSession, { signal });
  for (const [id, direction] of [['session-prev', -1], ['session-next', 1]] as const) {
    element(id).addEventListener('click', () => {
      const bounds = items.getBoundingClientRect();
      const controls = Array.from(items.children);
      const next = direction > 0
        ? controls.find((item) => item.getBoundingClientRect().right > bounds.right + 1)
        : controls.reverse().find((item) => item.getBoundingClientRect().left < bounds.left - 1);
      next?.scrollIntoView({ block: 'nearest', inline: direction > 0 ? 'start' : 'end' });
    }, { signal });
  }
  url.addEventListener('input', () => { editingAddress = true; }, { signal });

  element<HTMLButtonElement>('back').addEventListener(
    'click',
    () => {
      void invoke(BROWSER_CHROME_CHANNELS.back);
    },
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('forward').addEventListener(
    'click',
    () => {
      void invoke(BROWSER_CHROME_CHANNELS.forward);
    },
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('reload').addEventListener(
    'click',
    () => {
      void invoke(BROWSER_CHROME_CHANNELS.reload);
    },
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('inspect').addEventListener(
    'click',
    () => {
      void invoke(BROWSER_CHROME_CHANNELS.toggleInspection);
    },
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('tip-toggle').addEventListener(
    'click',
    () => {
      void invoke(BROWSER_CHROME_CHANNELS.toggleHoverTip);
    },
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('session').addEventListener(
    'click',
    () => {
      setSessionOpen(!sessionOpen);
    },
    { signal: domListeners.signal },
  );
  const runSessionAction = (channel: string): void => {
    void invoke(channel).finally(() => setSessionOpen(false));
  };
  element<HTMLButtonElement>('session-clear').addEventListener(
    'click',
    () => runSessionAction(BROWSER_CHROME_CHANNELS.clear),
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('session-disconnect').addEventListener(
    'click',
    () => runSessionAction(BROWSER_CHROME_CHANNELS.disconnect),
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('session-panel').addEventListener(
    'click',
    () => runSessionAction(BROWSER_CHROME_CHANNELS.togglePanel),
    { signal: domListeners.signal },
  );
  element<HTMLButtonElement>('session-panel-detach').addEventListener(
    'click',
    () => runSessionAction(BROWSER_CHROME_CHANNELS.togglePanelDetached),
    { signal: domListeners.signal },
  );
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (
        sessionOpen &&
        (!(event.target instanceof Element) || event.target.closest('#session-wrap') === null)
      ) {
        setSessionOpen(false);
      }
    },
    { signal: domListeners.signal },
  );
  form.addEventListener(
    'submit',
    (event) => {
      event.preventDefault();
      editingAddress = false;
      void invoke(BROWSER_CHROME_CHANNELS.navigate, url.value);
    },
    { signal: domListeners.signal },
  );

  const onChromeState = (_event: IpcRendererEvent, state: BrowserChromeState): void => {
    render(state);
  };
  const onPreferences = (_event: IpcRendererEvent, preferences: ShellPreferences): void => {
    shellPreferences.applyPreferences(preferences);
  };
  const onShellState = (_event: IpcRendererEvent, state: ShellState): void => {
    shellPreferences.applyShellState(state);
  };
  const onShift = (_event: IpcRendererEvent, held: unknown): void => {
    shellPreferences.setShiftHeld(held === true);
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && event.target === url) {
      editingAddress = false;
      url.value = url.title;
    }
    if (event.key === 'Escape' && sessionOpen) {
      event.preventDefault();
      setSessionOpen(false);
      element<HTMLButtonElement>('session').focus();
      return;
    }
    if (event.key === 'Shift') shellPreferences.setShiftHeld(true);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Shift') shellPreferences.setShiftHeld(false);
  };
  const onBlur = (): void => {
    shellPreferences.setShiftHeld(false);
  };

  ipcRenderer.on(BROWSER_CHROME_CHANNELS.state, onChromeState);
  ipcRenderer.on(BROWSER_CHROME_CHANNELS.preferences, onPreferences);
  ipcRenderer.on(SHELL_CHANNELS.state, onShellState);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.shift, onShift);
  window.addEventListener('keydown', onKeyDown, { signal: domListeners.signal });
  window.addEventListener('keyup', onKeyUp, { signal: domListeners.signal });
  window.addEventListener('blur', onBlur, { signal: domListeners.signal });
  shellPreferences.syncProvenanceActive();

  window.addEventListener(
    'unload',
    () => {
      domListeners.abort();
      ipcRenderer.removeListener(BROWSER_CHROME_CHANNELS.state, onChromeState);
      ipcRenderer.removeListener(BROWSER_CHROME_CHANNELS.preferences, onPreferences);
      ipcRenderer.removeListener(SHELL_CHANNELS.state, onShellState);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.shift, onShift);
      if (messageTimer !== null) clearTimeout(messageTimer);
    },
    { once: true },
  );
  ipcRenderer.send(BROWSER_CHROME_CHANNELS.ready);
});
