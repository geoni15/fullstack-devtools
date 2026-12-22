import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { expect, test } from '@playwright/test';
import { closeServer, freePort, startServer, waitFor } from './server-utils';

const appDir = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const MAP_TITLE = 'Mapa de flujo';
const PANEL_TITLE = 'Inspección';
const INSPECTOR_HOST_TITLE = 'Inspector · Fullstack DevTools';
const MAP_HOST_TITLE = 'Mapa de flujo · Fullstack DevTools';
const MAP_MARKER = 'marcador-mapa-e2e';
const CONFLICT_MESSAGE = 'El archivo cambió en disco. Recarga o guarda encima.';

type ViewKind = 'map' | 'panel' | 'page';

interface Fixture {
  frontendUrl: string;
  backendUrl: string;
  close(): Promise<void>;
}

interface ViewContents {
  id: number;
  isDestroyed(): boolean;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string): Promise<unknown>;
  focus(): void;
  insertText(text: string): void;
  sendInputEvent(event: Record<string, unknown>): void;
  debugger: {
    isAttached(): boolean;
    attach(protocolVersion?: string): void;
    sendCommand(method: string, params: unknown): Promise<unknown>;
    detach(): void;
  };
}

interface EditorSnapshot {
  exists: boolean;
  value: string;
  readOnly: boolean;
  dirtyHidden: boolean;
  saveHidden: boolean;
  reloadHidden: boolean;
  reloadDisabled: boolean;
  overwriteHidden: boolean;
  status: string;
  active: boolean;
  selectionStart: number;
  selectionEnd: number;
  scrollTop: number;
  cardId: string | null;
  expanded: boolean;
  codeOpen: boolean;
  mapHidden: boolean;
  compact: boolean;
  zoomVisible: boolean;
}

interface ConsoleMetrics {
  count: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  bottom: number;
}

let fixture: Fixture | null = null;
let electronApp: ElectronApplication;
let page: Page;
let baseDir = '';
let workspaceDir = '';
let userDataDir = '';
let mainFile = '';
let backendFile = '';

function launchEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VITE_DEV_SERVER_URL;
  return env;
}

async function startFixture(root: string): Promise<Fixture> {
  const backendPort = await freePort();
  const backendUrl = `http://127.0.0.1:${String(backendPort)}`;
  backendFile = path.join(root, 'backend', 'server.js');
  mainFile = path.join(root, 'src', 'main.js');

  fs.writeFileSync(
    backendFile,
    [
      "const http = require('node:http');",
      '',
      'function listarElementos(peticion, respuesta) {',
      "  respuesta.writeHead(200, { 'Content-Type': 'application/json' });",
      "  respuesta.end(JSON.stringify({ elementos: [{ id: 1, nombre: 'Genérico' }] }));",
      '}',
      '',
      'const rutas = new Map();',
      'const app = {',
      '  get(ruta, manejador) {',
      "    rutas.set('GET ' + ruta, manejador);",
      '  },',
      '};',
      '',
      "app.get('/api/elementos', listarElementos);",
      '',
      'const servidor = http.createServer((peticion, respuesta) => {',
      "  const manejador = rutas.get(peticion.method + ' ' + peticion.url);",
      '  if (manejador !== undefined) {',
      '    manejador(peticion, respuesta);',
      '    return;',
      '  }',
      '  respuesta.writeHead(404);',
      "  respuesta.end('no encontrado');",
      '});',
      '',
      "servidor.listen(Number(process.env.PORT), '127.0.0.1', () => {",
      "  console.log('backend genérico listo');",
      '});',
      '',
      ...Array.from({ length: 45 }, (_, index) => `// Espacio editable ${String(index + 1)}`),
      '',
    ].join('\n'),
    'utf8',
  );

  fs.writeFileSync(
    mainFile,
    [
      `export const MARCADOR = '${MAP_MARKER}';`,
      '',
      ...Array.from(
        { length: 75 },
        (_, index) => `// Línea editable del mapa ${String(index + 1)}`,
      ),
      '',
    ].join('\n'),
    'utf8',
  );

  const frontendScript = `
async function cargarElementos() {
  const respuesta = await fetch('${backendUrl}/api/elementos');
  const datos = await respuesta.json();
  document.getElementById('titulo').textContent = 'Elementos: ' + datos.elementos.length;
  console.log('carga de elementos completada');
}
document.getElementById('cargar').addEventListener('click', cargarElementos);
setTimeout(function () { void cargarElementos(); }, 300);
`;
  const frontend = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (pathname === '/src/app.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' });
      response.end(frontendScript);
      return;
    }
    if (pathname === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    if (pathname === '/' || pathname === '/index.html') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(`<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Fixture Fase 5</title></head>
  <body>
    <h1 id="titulo">Fixture pendiente</h1>
    <button id="cargar" type="button">Cargar elementos</button>
    <script src="/src/app.js"></script>
  </body>
</html>`);
      return;
    }
    response.writeHead(404);
    response.end('no encontrado');
  });
  const frontendPort = await startServer(frontend);
  return {
    frontendUrl: `http://127.0.0.1:${String(frontendPort)}`,
    backendUrl,
    close: async () => {
      await closeServer(frontend);
    },
  };
}

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdt-fase5-e2e-'));
  userDataDir = path.join(baseDir, 'user-data');
  workspaceDir = path.join(baseDir, 'proyecto');
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.mkdirSync(path.join(workspaceDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(workspaceDir, 'backend'), { recursive: true });
  fs.writeFileSync(
    path.join(workspaceDir, 'src', 'app.js'),
    '// Frontend servido por la fixture\n',
    'utf8',
  );
  fixture = await startFixture(workspaceDir);

  electronApp = await electron.launch({
    args: [appDir, `--user-data-dir=${userDataDir}`],
    env: launchEnv(),
  });
  page = await electronApp.firstWindow();
  await expect(page.getByRole('button', { name: 'Archivo', exact: true })).toBeVisible();

  await electronApp.evaluate(async ({ dialog }, rootPath: string) => {
    const stubbed = dialog as unknown as {
      showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }>;
    };
    stubbed.showOpenDialog = async () => ({ canceled: false, filePaths: [rootPath] });
  }, workspaceDir);
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Abrir proyecto…', exact: true }).click();
  await page.getByTestId('tree-dir-src').click();
  await expect(page.getByTestId('tree-file-src/main.js')).toBeVisible();

  if (fixture === null) throw new Error('La fixture HTTP no se inició.');
  await page.getByTestId('frontend-url').fill('http://127.0.0.1');
  await page.getByTestId('frontend-port').fill(new URL(fixture.frontendUrl).port);
  await page.getByTestId('backend-url').fill('http://127.0.0.1');
  await page.getByTestId('backend-port').fill(new URL(fixture.backendUrl).port);
  await page.getByTestId('backend-command').fill('node backend/server.js');
  await page.getByTestId('connect-submit').click();
  await waitForWindowPage('#url');
  await waitFor(async () => {
    try {
      return (await fetch(`${fixture?.backendUrl ?? ''}/api/elementos`)).ok;
    } catch {
      return false;
    }
  }, 'backend de la fixture');
  await clickInspectedElement('#cargar');
  await expect
    .poll(() => panelEval<string>('document.getElementById("backend")?.textContent ?? ""'))
    .toContain('listarElementos');
  await expect.poll(() => panelRequestCount()).toBeGreaterThan(0);
});

test.afterAll(async () => {
  if (electronApp !== undefined) {
    try {
      await mapEval<boolean>(`(() => {
        const discard = document.getElementById('map-guard-discard');
        if (!(discard instanceof HTMLButtonElement)) return false;
        discard.click();
        return true;
      })()`);
      await waitFor(
        async () =>
          (await mapEval<number>(
            'Array.from(document.querySelectorAll("#map-cards .info-dirty")).filter((item) => !item.hidden).length',
          )) === 0,
        'descarte de los buffers del mapa al cerrar la prueba',
        5_000,
      ).catch(() => undefined);
    } catch {
      // La vista puede haberse cerrado antes de llegar a la limpieza.
    }
    await electronApp.close();
  }
  if (fixture !== null) await fixture.close();
  if (baseDir !== '') fs.rmSync(baseDir, { recursive: true, force: true });
});

function titleFor(kind: ViewKind): string | null {
  if (kind === 'map') return MAP_TITLE;
  if (kind === 'panel') return PANEL_TITLE;
  return null;
}

function viewEval<T>(kind: ViewKind, source: string): Promise<T | null> {
  return electronApp.evaluate(
    async ({ BrowserWindow }, input: { title: string | null; source: string }) => {
      for (const win of BrowserWindow.getAllWindows()) {
        for (const child of win.contentView.children) {
          const contents = (child as unknown as { webContents?: ViewContents }).webContents;
          if (!contents || contents.isDestroyed()) continue;
          const matches =
            input.title === null
              ? contents.getURL().startsWith('http')
              : contents.getTitle() === input.title;
          if (matches) return (await contents.executeJavaScript(input.source)) as T;
        }
      }
      return null;
    },
    { title: titleFor(kind), source },
  ) as Promise<T | null>;
}

function mapEval<T>(source: string): Promise<T | null> {
  return viewEval<T>('map', source);
}

function panelEval<T>(source: string): Promise<T | null> {
  return viewEval<T>('panel', source);
}

function pageViewEval<T>(source: string): Promise<T | null> {
  return viewEval<T>('page', source);
}

function viewId(kind: ViewKind): Promise<number | null> {
  return electronApp.evaluate(({ BrowserWindow }, title: string | null) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const contents = (child as unknown as { webContents?: ViewContents }).webContents;
        if (!contents || contents.isDestroyed()) continue;
        const matches =
          title === null ? contents.getURL().startsWith('http') : contents.getTitle() === title;
        if (matches) return contents.id;
      }
    }
    return null;
  }, titleFor(kind)) as Promise<number | null>;
}

async function waitForWindowPage(selector: string): Promise<Page> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    for (const candidate of electronApp.windows()) {
      try {
        if ((await candidate.locator(selector).count()) > 0) return candidate;
      } catch {
        // La ventana pudo cerrarse durante el sondeo.
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`No se encontró una ventana con ${selector}.`);
}

async function clickInspectedElement(selector: string): Promise<void> {
  await expect
    .poll(
      () =>
        electronApp.evaluate(async ({ BrowserWindow }, target: string) => {
          for (const win of BrowserWindow.getAllWindows()) {
            for (const child of win.contentView.children) {
              const contents = (child as unknown as { webContents?: ViewContents }).webContents;
              if (!contents || contents.isDestroyed() || !contents.getURL().startsWith('http'))
                continue;
              win.show();
              win.focus();
              contents.focus();
              const point = (await contents.executeJavaScript(`(() => {
              const element = document.querySelector(${JSON.stringify(target)});
              if (!(element instanceof HTMLElement)) return null;
              element.scrollIntoView({ block: 'center', inline: 'center' });
              const rect = element.getBoundingClientRect();
              return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
            })()`)) as { x: number; y: number } | null;
              if (point === null) return false;
              const debuggerApi = contents.debugger;
              await debuggerApi.sendCommand('Input.dispatchMouseEvent', {
                type: 'mouseMoved',
                x: point.x,
                y: point.y,
              });
              await debuggerApi.sendCommand('Input.dispatchMouseEvent', {
                type: 'mousePressed',
                x: point.x,
                y: point.y,
                button: 'left',
                clickCount: 1,
              });
              await debuggerApi.sendCommand('Input.dispatchMouseEvent', {
                type: 'mouseReleased',
                x: point.x,
                y: point.y,
                button: 'left',
                clickCount: 1,
              });
              return true;
            }
          }
          return false;
        }, selector),
      { timeout: 20_000 },
    )
    .toBe(true);
}

async function panMapCardIntoView(selector: string): Promise<void> {
  await electronApp.evaluate(
    async ({ BrowserWindow }, input: { title: string | null; selector: string }) => {
      for (const win of BrowserWindow.getAllWindows()) {
        for (const child of win.contentView.children) {
          const contents = (child as unknown as { webContents?: ViewContents }).webContents;
          if (!contents || contents.isDestroyed() || contents.getTitle() !== input.title) continue;
          const pan = (await contents.executeJavaScript(`(() => {
            const target = document.querySelector(${JSON.stringify(input.selector)});
            const host = document.getElementById('map-canvas');
            if (!(target instanceof HTMLElement) || !target.closest('#map-cards') || !(host instanceof HTMLElement)) return null;
            const rect = target.getBoundingClientRect();
            const clip = host.getBoundingClientRect();
            const dx = clip.left + clip.width / 2 - (rect.left + rect.width / 2);
            const dy = clip.top + clip.height / 2 - (rect.top + rect.height / 2);
            if (rect.left >= clip.left && rect.right <= clip.right && rect.top >= clip.top && rect.bottom <= clip.bottom) return null;
            const length = Math.max(1, Math.hypot(dx, dy));
            const reach = Math.min(220, clip.width * 0.3, clip.height * 0.3);
            const startX = clip.left + clip.width / 2 - (dx / length) * reach;
            const startY = clip.top + clip.height / 2 - (dy / length) * reach;
            const offsets = [[0, 0], [0, -40], [0, 40], [-40, 0], [40, 0], [-80, 0], [80, 0]];
            for (const [ox, oy] of offsets) {
              const x = Math.round(startX + ox);
              const y = Math.round(startY + oy);
              const hit = document.elementFromPoint(x, y);
              if (!(hit instanceof Element) || hit.closest('#map-svg') === null || hit.closest('.flow-node, .info-card') !== null) continue;
              return { x, y, endX: Math.round(x + dx), endY: Math.round(y + dy) };
            }
            return null;
          })()`)) as { x: number; y: number; endX: number; endY: number } | null;
          if (pan === null) return null;
          contents.sendInputEvent({ type: 'mouseMove', x: pan.x, y: pan.y });
          contents.sendInputEvent({
            type: 'mouseDown',
            x: pan.x,
            y: pan.y,
            button: 'left',
            buttons: 1,
            clickCount: 1,
          });
          contents.sendInputEvent({
            type: 'mouseMove',
            x: pan.endX,
            y: pan.endY,
            button: 'left',
            buttons: 1,
          });
          contents.sendInputEvent({
            type: 'mouseUp',
            x: pan.x,
            y: pan.y,
            button: 'left',
            buttons: 0,
            clickCount: 1,
          });
          await contents.executeJavaScript(
            'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
          );
          return true;
        }
      }
      return null;
    },
    { title: titleFor('map'), selector },
  );
}

async function clickViewElement(kind: ViewKind, selector: string): Promise<void> {
  if (kind === 'map' && selector.includes('#map-cards')) {
    await zoomMapUntilTextVisible();
    await panMapCardIntoView(selector);
    await mapEval(`(() => {
      const counters = globalThis.__bdtE2eClicks;
      if (counters !== undefined) {
        counters.world = 0;
        counters.map = 0;
      }
      return true;
    })()`);
  }
  const clicked = await electronApp.evaluate(
    async (
      { BrowserWindow },
      input: { title: string | null; selector: string; scroll: boolean },
    ) => {
      for (const win of BrowserWindow.getAllWindows()) {
        for (const child of win.contentView.children) {
          const contents = (child as unknown as { webContents?: ViewContents }).webContents;
          if (!contents || contents.isDestroyed()) continue;
          const matches =
            input.title === null
              ? contents.getURL().startsWith('http')
              : contents.getTitle() === input.title;
          if (!matches) continue;
          win.show();
          win.focus();
          contents.focus();
          const target = (await contents.executeJavaScript(`(() => {
            const element = document.querySelector(${JSON.stringify(input.selector)});
            if (!(element instanceof HTMLElement)) return null;
            if (${String(input.scroll)}) element.scrollIntoView({ block: 'center', inline: 'center' });
            const rect = element.getBoundingClientRect();
            const xs = [0.5, 0.25, 0.75];
            const ys = [0.5, 0.25, 0.75];
            for (const fx of xs) {
              for (const fy of ys) {
                const x = Math.round(rect.left + rect.width * fx);
                const y = Math.round(rect.top + rect.height * fy);
                const hit = document.elementFromPoint(x, y);
                if (hit === element || (hit instanceof Node && element.contains(hit))) {
                  return { x, y, width: rect.width, height: rect.height };
                }
              }
            }
            const centerX = Math.round(rect.left + rect.width / 2);
            const centerY = Math.round(rect.top + rect.height / 2);
            const chain = [];
            for (let node = element; node !== null; node = node.parentElement) {
              const style = getComputedStyle(node);
              const bounds = node.getBoundingClientRect();
              chain.push({
                tag: node.tagName,
                id: node.id,
                className: node.className,
                pointerEvents: style.pointerEvents,
                position: style.position,
                zIndex: style.zIndex,
                overflow: style.overflow,
                rect: { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom },
              });
            }
            return {
              x: centerX,
              y: centerY,
              width: rect.width,
              height: rect.height,
              rect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom },
              clip: (() => {
                const host = document.getElementById('map-canvas')?.getBoundingClientRect();
                return host === undefined ? null : { left: host.left, top: host.top, right: host.right, bottom: host.bottom };
              })(),
              blockedBy: document.elementFromPoint(centerX, centerY)?.outerHTML.slice(0, 300) ?? null,
              blockedStack: document.elementsFromPoint(centerX, centerY).slice(0, 8).map((item) => item.outerHTML.slice(0, 160)),
              targetChain: chain,
            };
          })()`)) as {
            x: number;
            y: number;
            width: number;
            height: number;
            rect?: { left: number; top: number; right: number; bottom: number };
            clip?: { left: number; top: number; right: number; bottom: number } | null;
            blockedBy?: string | null;
            blockedStack?: string[];
            targetChain?: unknown[];
          } | null;
          if (target === null) throw new Error(`No se encontró ${input.selector} en la vista.`);
          if (target.width <= 0 || target.height <= 0) {
            throw new Error(`${input.selector} no tiene superficie visible en la vista.`);
          }
          if (target.blockedBy !== undefined) {
            throw new Error(
              `${input.selector} está bloqueado en la vista por: ${target.blockedBy ?? 'ningún elemento'}; rect=${JSON.stringify(target.rect)}; clip=${JSON.stringify(target.clip)}; pila=${JSON.stringify(target.blockedStack)}; cadena=${JSON.stringify(target.targetChain)}`,
            );
          }
          contents.sendInputEvent({ type: 'mouseMove', x: target.x, y: target.y });
          contents.sendInputEvent({
            type: 'mouseDown',
            x: target.x,
            y: target.y,
            button: 'left',
            clickCount: 1,
          });
          contents.sendInputEvent({
            type: 'mouseUp',
            x: target.x,
            y: target.y,
            button: 'left',
            clickCount: 1,
          });
          return true;
        }
      }
      return false;
    },
    { title: titleFor(kind), selector, scroll: kind !== 'map' },
  );
  expect(clicked).toBe(true);
}

async function wheelViewElement(kind: ViewKind, selector: string, deltaY: number): Promise<void> {
  if (kind === 'map' && selector.includes('#map-cards')) {
    await zoomMapUntilTextVisible();
    await panMapCardIntoView(selector);
  }
  const sent = await electronApp.evaluate(
    async (
      { BrowserWindow },
      input: { title: string | null; selector: string; deltaY: number },
    ) => {
      for (const win of BrowserWindow.getAllWindows()) {
        for (const child of win.contentView.children) {
          const contents = (child as unknown as { webContents?: ViewContents }).webContents;
          if (!contents || contents.isDestroyed()) continue;
          const matches =
            input.title === null
              ? contents.getURL().startsWith('http')
              : contents.getTitle() === input.title;
          if (!matches) continue;
          win.show();
          win.focus();
          contents.focus();
          const point = (await contents.executeJavaScript(`(() => {
            const element = document.querySelector(${JSON.stringify(input.selector)});
            if (!(element instanceof HTMLElement)) return null;
            const rect = element.getBoundingClientRect();
            for (const fx of [0.5, 0.25, 0.75]) {
              for (const fy of [0.5, 0.25, 0.75]) {
                const x = Math.round(rect.left + rect.width * fx);
                const y = Math.round(rect.top + rect.height * fy);
                const hit = document.elementFromPoint(x, y);
                if (hit === element || (hit instanceof Node && element.contains(hit))) {
                  return { x, y };
                }
              }
            }
            return null;
          })()`)) as { x: number; y: number } | null;
          if (point === null) throw new Error(`No se pudo apuntar la rueda a ${input.selector}.`);
          contents.sendInputEvent({ type: 'mouseMove', x: point.x, y: point.y });
          const attachedForTest = !contents.debugger.isAttached();
          if (attachedForTest) contents.debugger.attach('1.3');
          try {
            await contents.debugger.sendCommand('Input.dispatchMouseEvent', {
              type: 'mouseWheel',
              x: point.x,
              y: point.y,
              deltaX: 0,
              deltaY: input.deltaY,
              button: 'none',
              buttons: 0,
            });
          } finally {
            if (attachedForTest) contents.debugger.detach();
          }
          return true;
        }
      }
      return false;
    },
    { title: titleFor(kind), selector, deltaY },
  );
  expect(sent).toBe(true);
}

async function typeViewText(kind: ViewKind, selector: string, text: string): Promise<void> {
  const typed = await electronApp.evaluate(
    async ({ BrowserWindow }, input: { title: string | null; selector: string; text: string }) => {
      for (const win of BrowserWindow.getAllWindows()) {
        for (const child of win.contentView.children) {
          const contents = (child as unknown as { webContents?: ViewContents }).webContents;
          if (!contents || contents.isDestroyed()) continue;
          const matches =
            input.title === null
              ? contents.getURL().startsWith('http')
              : contents.getTitle() === input.title;
          if (!matches) continue;
          contents.focus();
          await contents.executeJavaScript(`(() => {
            const editor = document.querySelector(${JSON.stringify(input.selector)});
            if (!(editor instanceof HTMLTextAreaElement)) throw new Error('Editor no disponible');
            editor.focus();
            editor.setSelectionRange(editor.value.length, editor.value.length);
          })()`);
          contents.insertText(`${input.text}\n`);
          return true;
        }
      }
      return false;
    },
    { title: titleFor(kind), selector, text },
  );
  expect(typed).toBe(true);
}

async function pressViewCtrlS(kind: ViewKind): Promise<void> {
  const pressed = await electronApp.evaluate(({ BrowserWindow }, title: string | null) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const contents = (child as unknown as { webContents?: ViewContents }).webContents;
        if (!contents || contents.isDestroyed()) continue;
        const matches =
          title === null ? contents.getURL().startsWith('http') : contents.getTitle() === title;
        if (!matches) continue;
        contents.focus();
        contents.sendInputEvent({ type: 'keyDown', keyCode: 'Control' });
        contents.sendInputEvent({ type: 'keyDown', keyCode: 'S', modifiers: ['control'] });
        contents.sendInputEvent({ type: 'keyUp', keyCode: 'S', modifiers: ['control'] });
        contents.sendInputEvent({ type: 'keyUp', keyCode: 'Control' });
        return true;
      }
    }
    return false;
  }, titleFor(kind));
  expect(pressed).toBe(true);
}

async function pressViewEscape(kind: ViewKind): Promise<void> {
  const pressed = await electronApp.evaluate(({ BrowserWindow }, title: string | null) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const contents = (child as unknown as { webContents?: ViewContents }).webContents;
        if (!contents || contents.isDestroyed()) continue;
        const matches =
          title === null ? contents.getURL().startsWith('http') : contents.getTitle() === title;
        if (!matches) continue;
        contents.focus();
        contents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
        contents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
        return true;
      }
    }
    return false;
  }, titleFor(kind));
  expect(pressed).toBe(true);
}

function editorSelector(kind: ViewKind): string {
  return kind === 'map' ? '#map-cards textarea.info-editor' : '#backend-code textarea.panel-editor';
}

function editorSnapshot(kind: ViewKind): Promise<EditorSnapshot | null> {
  const source =
    kind === 'map'
      ? `(() => {
          const editor = document.querySelector('#map-cards textarea.info-editor');
          if (!(editor instanceof HTMLTextAreaElement)) return null;
          const wrap = editor.closest('.info-edit');
          const dirty = wrap?.querySelector('.info-dirty');
          const status = wrap?.querySelector('.info-edit-status');
          const save = wrap?.querySelector('.info-save-run');
          const reload = wrap?.querySelector('.info-save-reload');
          const overwrite = wrap?.querySelector('.info-save-over');
          const section = editor.closest('.info-section');
          return {
            exists: true,
            value: editor.value,
            readOnly: editor.readOnly,
            dirtyHidden: dirty instanceof HTMLElement ? dirty.hidden : true,
            saveHidden: save instanceof HTMLButtonElement ? save.hidden : true,
            reloadHidden: reload instanceof HTMLButtonElement ? reload.hidden : false,
            reloadDisabled: reload instanceof HTMLButtonElement ? reload.disabled : true,
            overwriteHidden: overwrite instanceof HTMLButtonElement ? overwrite.hidden : false,
            status: status?.textContent ?? '',
            active: document.activeElement === editor,
            selectionStart: editor.selectionStart,
            selectionEnd: editor.selectionEnd,
            scrollTop: editor.scrollTop,
            cardId: editor.closest('.info-card')?.getAttribute('data-card-id') ?? null,
            expanded: editor.closest('.info-card')?.classList.contains('is-expanded') === true,
            codeOpen: section?.classList.contains('is-open') === true,
            mapHidden: document.getElementById('map')?.hidden === true,
            compact: document.getElementById('map-compact')?.checked === true,
            zoomVisible: getComputedStyle(document.getElementById('map-cards')).visibility !== 'hidden',
          };
        })()`
      : `(() => {
          const editor = document.querySelector('#backend-code textarea.panel-editor');
          if (!(editor instanceof HTMLTextAreaElement)) return null;
          const bar = editor.closest('.panel-edit')?.querySelector('.panel-savebar');
          const buttons = bar?.querySelectorAll('button') ?? [];
          const dirty = editor.closest('.panel-edit')?.querySelector('.panel-dirty');
          const status = editor.closest('.panel-edit')?.querySelector('.panel-edit-status');
          return {
            exists: true,
            value: editor.value,
            readOnly: editor.readOnly,
            dirtyHidden: dirty instanceof HTMLElement ? dirty.hidden : true,
            saveHidden: buttons[0] instanceof HTMLButtonElement ? buttons[0].hidden : true,
            reloadHidden: buttons[1] instanceof HTMLButtonElement ? buttons[1].hidden : true,
            reloadDisabled: buttons[1] instanceof HTMLButtonElement ? buttons[1].disabled : true,
            overwriteHidden: buttons[2] instanceof HTMLButtonElement ? buttons[2].hidden : true,
            status: status?.textContent ?? '',
            active: document.activeElement === editor,
            selectionStart: editor.selectionStart,
            selectionEnd: editor.selectionEnd,
            scrollTop: editor.scrollTop,
            cardId: editor.closest('.panel-code-card')?.getAttribute('data-node-id') ?? null,
            expanded: true,
            codeOpen: true,
            mapHidden: false,
            compact: false,
            zoomVisible: true,
          };
        })()`;
  return kind === 'map' ? mapEval<EditorSnapshot>(source) : panelEval<EditorSnapshot>(source);
}

async function waitForEditor(kind: ViewKind, marker: string, requireVisible = true): Promise<void> {
  const expected: Record<string, unknown> = {
    exists: true,
    readOnly: false,
    value: expect.stringContaining(marker),
    codeOpen: true,
    expanded: true,
    mapHidden: false,
    compact: false,
  };
  if (requireVisible) expected.zoomVisible = true;
  await expect.poll(() => editorSnapshot(kind)).toMatchObject(expected);
}

async function toggleMapCodeSection(cardId: string | null): Promise<void> {
  expect(cardId).not.toBeNull();
  expect(
    await mapEval<boolean>(`(() => {
      const card = Array.from(document.querySelectorAll('.info-card[data-card-id]')).find(
        (item) => item.getAttribute('data-card-id') === ${JSON.stringify(cardId)},
      );
      const toggle = Array.from(card?.querySelectorAll('.info-toggle') ?? []).find(
        (item) => item.textContent?.includes('Código'),
      );
      if (!(toggle instanceof HTMLElement)) return false;
      toggle.click();
      return true;
    })()`),
  ).toBe(true);
}

async function appendEditorText(kind: ViewKind, text: string): Promise<void> {
  await clickViewElement(kind, editorSelector(kind));
  await typeViewText(kind, editorSelector(kind), text);
  await expect
    .poll(async () => {
      const snapshot = await editorSnapshot(kind);
      return snapshot?.value.includes(text) === true && snapshot.dirtyHidden === false;
    })
    .toBe(true);
}

async function setEditorFocus(
  kind: ViewKind,
  start: number,
  end: number,
  top: number,
): Promise<void> {
  await viewEval(
    kind,
    `(() => {
      const editor = document.querySelector(${JSON.stringify(editorSelector(kind))});
      if (!(editor instanceof HTMLTextAreaElement)) throw new Error('Editor no disponible');
      editor.focus();
      editor.setSelectionRange(${String(start)}, ${String(end)});
      editor.scrollTop = ${String(top)};
      return true;
    })()`,
  );
}

function appendDisk(file: string, text: string): void {
  const content = fs.readFileSync(file, 'utf8');
  const previousMtime = fs.statSync(file).mtimeMs;
  fs.writeFileSync(file, `${content}${text}`, 'utf8');
  const stamp = new Date(Math.max(Date.now(), previousMtime) + 5_000);
  fs.utimesSync(file, stamp, stamp);
}

async function holdIpcPayload(
  channel: string,
  target: { path: string; type?: string },
): Promise<void> {
  const installed = await electronApp.evaluate(
    ({ ipcMain }, input: { channel: string; path: string; type?: string }) => {
      type Handler = (event: unknown, ...args: unknown[]) => unknown;
      const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })
        ._invokeHandlers;
      const original = handlers?.get(input.channel);
      if (handlers === undefined || original === undefined) return false;
      let release = (): void => undefined;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const state = { channel: input.channel, original, blocked, release };
      (globalThis as unknown as { __bdtHeldIpc?: typeof state }).__bdtHeldIpc = state;
      handlers.set(input.channel, async (event, ...args) => {
        const payload = args[0] as { path?: unknown; type?: unknown } | undefined;
        if (
          payload?.path === input.path &&
          (input.type === undefined || payload.type === input.type)
        ) {
          await blocked;
        }
        return original(event, ...args);
      });
      return true;
    },
    { channel, ...target },
  );
  expect(installed).toBe(true);
}

async function releaseHeldIpc(): Promise<void> {
  const released = await electronApp.evaluate(({ ipcMain }) => {
    type Handler = (event: unknown, ...args: unknown[]) => unknown;
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })
      ._invokeHandlers;
    const state = (
      globalThis as unknown as {
        __bdtHeldIpc?: {
          channel: string;
          original: Handler;
          release(): void;
        };
      }
    ).__bdtHeldIpc;
    if (handlers === undefined || state === undefined) return false;
    handlers.set(state.channel, state.original);
    delete (globalThis as unknown as { __bdtHeldIpc?: unknown }).__bdtHeldIpc;
    state.release();
    return true;
  });
  expect(released).toBe(true);
}

async function triggerTraffic(): Promise<void> {
  expect(
    await pageViewEval<boolean>(
      `(() => { document.getElementById('cargar')?.click(); return true; })()`,
    ),
  ).toBe(true);
}

function panelRequestCount(): Promise<number | null> {
  return panelEval<number>('document.querySelectorAll("#requests .request").length');
}

async function openPanelBackendEditor(waitForLoaded = true): Promise<void> {
  await clickViewElement('panel', '.mode[data-mode="backend"]');
  await expect
    .poll(() =>
      panelEval<boolean>(
        'document.querySelector(\'.mode[data-mode="backend"]\')?.getAttribute("aria-selected") === "true"',
      ),
    )
    .toBe(true);
  await expect
    .poll(() =>
      panelEval<boolean>('document.getElementById("backend-code-toggle")?.hidden === false'),
    )
    .toBe(true);
  if (
    (await panelEval<string | null>(
      'document.getElementById("backend-code-toggle")?.getAttribute("aria-expanded") ?? null',
    )) !== 'true'
  ) {
    await clickViewElement('panel', '#backend-code-toggle');
  }
  if (waitForLoaded) await waitForEditor('panel', 'function listarElementos');
  else {
    await expect
      .poll(() => editorSnapshot('panel'))
      .toMatchObject({ exists: true, readOnly: true });
  }
  await expect
    .poll(() =>
      panelEval<boolean>(`(() => {
        const editor = document.querySelector('#backend-code textarea.panel-editor');
        const rect = editor?.getBoundingClientRect();
        return (rect?.width ?? 0) > 0 && (rect?.height ?? 0) > 0;
      })()`),
    )
    .toBe(true);
  expect(
    await panelEval<{
      containerHidden: boolean;
      bodyCodeMode: boolean;
      width: number;
      height: number;
    }>(
      `(() => {
        const editor = document.querySelector('#backend-code textarea.panel-editor');
        const rect = editor?.getBoundingClientRect();
        return {
          containerHidden: document.getElementById('backend-code')?.hidden ?? true,
          bodyCodeMode: document.body.classList.contains('code-mode'),
          width: rect?.width ?? 0,
          height: rect?.height ?? 0,
        };
      })()`,
    ),
  ).toMatchObject({ containerHidden: false, bodyCodeMode: false });
}

async function zoomMapUntilTextVisible(): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (
      await mapEval<boolean>(
        `getComputedStyle(document.getElementById('map-cards')).visibility === 'visible'`,
      )
    ) {
      return;
    }
    await clickViewElement('map', '#map-zoom-in');
    await mapEval<boolean>(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))',
    );
  }
  expect(
    await mapEval<boolean>(
      `getComputedStyle(document.getElementById('map-cards')).visibility === 'visible'`,
    ),
  ).toBe(true);
}

async function openMapBackendEditor(waitForLoaded = true): Promise<void> {
  await page.getByTestId('view-map').click();
  await expect
    .poll(() => mapEval<boolean>('document.getElementById("map-compact") !== null'))
    .toBe(true);
  await mapEval(`(() => {
    const compact = document.getElementById('map-compact');
    const search = document.getElementById('map-search');
    if (!(compact instanceof HTMLInputElement) || !(search instanceof HTMLInputElement)) return false;
    compact.checked = false;
    compact.dispatchEvent(new Event('change', { bubbles: true }));
    search.value = 'backend/server.js';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await expect
    .poll(() =>
      mapEval<boolean>(
        `Array.from(document.querySelectorAll('#map-results .map-result')).some((item) => item.textContent?.includes('backend/server.js'))`,
      ),
    )
    .toBe(true);
  await mapEval(`(() => {
    const result = Array.from(document.querySelectorAll('#map-results .map-result')).find((item) => item.textContent?.includes('backend/server.js'));
    if (!(result instanceof HTMLElement)) return false;
    result.setAttribute('data-e2e-backend-result', 'true');
    return true;
  })()`);
  await clickViewElement('map', '[data-e2e-backend-result="true"]');
  await zoomMapUntilTextVisible();
  await expect
    .poll(() =>
      mapEval<boolean>(`(() => {
        const selected = document.querySelector('.flow-node.is-selected')?.getAttribute('data-node-id') ?? '';
        return selected !== '' && Array.from(document.querySelectorAll('.info-card[data-card-id^="canvas:"]')).some((card) => card.getAttribute('data-card-id') === 'canvas:' + selected && card.textContent?.includes('backend/server.js'));
      })()`),
    )
    .toBe(true);
  const cardId =
    (await mapEval<string | null>(
      'document.querySelector(".flow-node.is-selected")?.getAttribute("data-node-id") ?? ""',
    )) ?? '';
  expect(cardId).not.toBe('');
  const canvasCardId = `canvas:${cardId}`;
  await mapEval(`(() => {
    const card = Array.from(document.querySelectorAll('.info-card[data-card-id^="canvas:"]')).find((item) => item.getAttribute('data-card-id') === ${JSON.stringify(canvasCardId)});
    const expander = card?.querySelector('.info-expander');
    if (expander?.getAttribute('aria-expanded') === 'false') expander.click();
    return Boolean(card);
  })()`);
  await expect
    .poll(() =>
      mapEval<boolean>(
        `Array.from(document.querySelectorAll('.info-card[data-card-id^="canvas:"]')).some((card) => card.getAttribute('data-card-id') === ${JSON.stringify(canvasCardId)} && card.classList.contains('is-expanded'))`,
      ),
    )
    .toBe(true);
  await mapEval(`(() => {
    const card = Array.from(document.querySelectorAll('.info-card[data-card-id^="canvas:"]')).find((item) => item.getAttribute('data-card-id') === ${JSON.stringify(canvasCardId)});
    const toggle = Array.from(card?.querySelectorAll('.info-toggle') ?? []).find((item) => item.textContent?.includes('Código'));
    if (toggle?.getAttribute('aria-expanded') === 'false') toggle.click();
    return Boolean(toggle);
  })()`);
  await zoomMapUntilTextVisible();
  if (waitForLoaded) await waitForEditor('map', 'function listarElementos');
  else {
    await expect.poll(() => editorSnapshot('map')).toMatchObject({ exists: true, readOnly: true });
  }
}

async function selectedBackendMapNodeId(): Promise<string> {
  await expect
    .poll(() =>
      mapEval<boolean>(`(() => {
        const selected = document.querySelector('.flow-node.is-selected')?.getAttribute('data-node-id') ?? '';
        const card = Array.from(document.querySelectorAll('#map-cards .info-card[data-card-id^="canvas:"]')).find((item) => item.getAttribute('data-card-id') === 'canvas:' + selected);
        return selected !== '' && card?.textContent?.includes('backend/server.js') === true;
      })()`),
    )
    .toBe(true);
  const selectedId =
    (await mapEval<string | null>(
      'document.querySelector(".flow-node.is-selected")?.getAttribute("data-node-id") ?? ""',
    )) ?? '';
  expect(selectedId).not.toBe('');
  return selectedId;
}

async function instrumentMapClicks(): Promise<void> {
  await mapEval(`(() => {
    const state = { world: 0, map: 0 };
    globalThis.__bdtE2eClicks = state;
    document.getElementById('map-cards-world')?.addEventListener('click', () => { state.world += 1; });
    document.getElementById('map')?.addEventListener('click', () => { state.map += 1; });
    return true;
  })()`);
}

async function resetMapClicks(): Promise<void> {
  await mapEval(`(() => {
    const state = globalThis.__bdtE2eClicks;
    if (state !== undefined) { state.world = 0; state.map = 0; }
    return true;
  })()`);
}

function mapClickCounts(): Promise<{ world: number; map: number } | null> {
  return mapEval<{ world: number; map: number }>('globalThis.__bdtE2eClicks ?? null');
}

async function expectNoMapButtonBubble(selectedId: string): Promise<void> {
  expect(await mapClickCounts()).toEqual({ world: 0, map: 0 });
  expect(
    await mapEval<string | null>(
      'document.querySelector(".flow-node.is-selected")?.getAttribute("data-node-id") ?? null',
    ),
  ).toBe(selectedId);
  await expect.poll(async () => (await editorSnapshot('map'))?.exists).toBe(true);
}

async function closeHost(title: string): Promise<void> {
  const closed = await electronApp.evaluate(({ BrowserWindow }, target: string) => {
    const win = BrowserWindow.getAllWindows().find((candidate) => candidate.getTitle() === target);
    if (win === undefined) return false;
    win.close();
    return true;
  }, title);
  expect(closed).toBe(true);
}

async function waitForHost(title: string, present: boolean): Promise<void> {
  await expect
    .poll(() =>
      electronApp.evaluate(
        ({ BrowserWindow }, target: string) =>
          BrowserWindow.getAllWindows().some((candidate) => candidate.getTitle() === target),
        title,
      ),
    )
    .toBe(present);
}

async function consoleMetrics(): Promise<ConsoleMetrics> {
  return page.locator('.console-list').evaluate((node) => ({
    count: node.querySelectorAll('.console-row').length,
    scrollTop: node.scrollTop,
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
    bottom: node.scrollHeight - node.scrollTop - node.clientHeight,
  }));
}

async function positionConsole(distance: number): Promise<number> {
  return page.locator('.console-list').evaluate((node, gap) => {
    node.scrollTop = node.scrollHeight - node.clientHeight - gap;
    node.dispatchEvent(new Event('scroll'));
    return node.scrollTop;
  }, distance);
}

async function expectTabCountMatchesRows(
  tabTestId: string,
  rowSelector: string,
  countSelector: string,
): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        ({ tabTestId: tabId, rowSelector: rows, countSelector: counter }) => {
          const tab = document.querySelector(`[data-testid="${tabId}"]`);
          const value = Number(tab?.querySelector(counter)?.textContent);
          return value === document.querySelectorAll(rows).length;
        },
        { tabTestId, rowSelector, countSelector },
      ),
    )
    .toBe(true);
}

test('FilterTabs conserva ARIA, activos y contadores; useStickToBottom respeta el umbral de 24 px', async () => {
  await page.getByTestId('bottom-tab-registro').click();
  const activityTabs = page.getByRole('tablist', { name: 'Filtrar actividad' });
  await expect(activityTabs.getByRole('tab')).toHaveCount(6);
  for (const id of ['all', 'request', 'frontend', 'backend', 'sql', 'json']) {
    const tab = activityTabs.getByTestId(`activity-filter-${id}`);
    await expect(tab).toHaveAttribute('role', 'tab');
    await expect(tab).toHaveAttribute('aria-selected', id === 'all' ? 'true' : 'false');
    await expect(tab.locator('.activity-count')).toHaveText(/^\d+$/);
  }
  await expect(activityTabs.getByTestId('activity-filter-all')).toHaveClass(/is-active/);
  await expectTabCountMatchesRows(
    'activity-filter-all',
    '[data-testid="activity-row"]',
    '.activity-count',
  );

  await page.getByTestId('bottom-tab-peticiones').click();
  const timelineTabs = page.getByRole('tablist', { name: 'Filtrar peticiones' });
  await expect(timelineTabs.getByRole('tab')).toHaveCount(4);
  await expect(timelineTabs.getByTestId('filter-all')).toHaveAttribute('aria-selected', 'true');
  await expect(timelineTabs.getByTestId('filter-all')).toHaveClass(/is-active/);
  expect(
    Number(await timelineTabs.getByTestId('filter-all').locator('.filter-count').innerText()),
  ).toBeGreaterThan(0);
  await expectTabCountMatchesRows('filter-all', '.request-row', '.filter-count');

  await page.getByTestId('bottom-tab-seguridad').click();
  const severityTabs = page.getByRole('tablist', { name: 'Filtrar hallazgos por gravedad' });
  const categoryTabs = page.getByRole('tablist', { name: 'Filtrar hallazgos por tipo' });
  await expect(severityTabs.getByRole('tab')).toHaveCount(5);
  await expect(categoryTabs.getByRole('tab')).toHaveCount(5);
  await expect(severityTabs.getByTestId('security-severity-all')).toHaveClass(/is-active/);
  await expect(categoryTabs.getByTestId('security-category-all')).toHaveClass(/is-active/);

  await page.getByTestId('bottom-tab-consola').click();
  await pageViewEval(
    'for (let index = 0; index < 80; index += 1) console.log("mensaje-fase5-" + index);',
  );
  await expect.poll(() => page.getByTestId('console-row').count()).toBeGreaterThanOrEqual(80);
  const consoleTabs = page.getByRole('tablist', { name: 'Filtrar consola por origen' });
  await expect(consoleTabs.getByRole('tab')).toHaveCount(3);
  await expect(consoleTabs.getByTestId('console-filter-all')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(consoleTabs.getByTestId('console-filter-all')).toHaveClass(/is-active/);
  await expect(consoleTabs.getByTestId('console-filter-problems')).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  await consoleTabs.getByTestId('console-filter-frontend').click();
  await expect(consoleTabs.getByTestId('console-filter-frontend')).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(consoleTabs.getByTestId('console-filter-frontend')).toHaveClass(/is-active/);
  expect(
    await page
      .getByTestId('console-row')
      .evaluateAll((rows) => rows.every((row) => row.getAttribute('data-source') === 'frontend')),
  ).toBe(true);
  await consoleTabs.getByTestId('console-filter-all').click();
  await consoleTabs.getByTestId('console-filter-problems').click();
  await expect(consoleTabs.getByTestId('console-filter-problems')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectTabCountMatchesRows(
    'console-filter-problems',
    '[data-testid="console-row"]',
    '.activity-count',
  );
  expect(
    await page
      .getByTestId('console-row')
      .evaluateAll((rows) =>
        rows.every((row) =>
          ['warn', 'error', 'exception'].includes(row.getAttribute('data-level') ?? ''),
        ),
      ),
  ).toBe(true);
  await consoleTabs.getByTestId('console-filter-problems').click();
  await consoleTabs.getByTestId('console-filter-all').click();

  await expect.poll(async () => (await consoleMetrics()).bottom).toBeLessThan(2);
  expect((await consoleMetrics()).scrollHeight).toBeGreaterThan(
    (await consoleMetrics()).clientHeight,
  );

  for (const distance of [25, 24]) {
    const beforeCount = (await consoleMetrics()).count;
    const positionedTop = await positionConsole(distance);
    await pageViewEval(`console.log('umbral-${String(distance)}');`);
    await expect.poll(() => page.getByTestId('console-row').count()).toBe(beforeCount + 1);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    expect(Math.abs((await consoleMetrics()).scrollTop - positionedTop)).toBeLessThan(2);
  }

  const beforeStick = (await consoleMetrics()).count;
  await positionConsole(23);
  await pageViewEval("console.log('umbral-23');");
  await expect.poll(() => page.getByTestId('console-row').count()).toBe(beforeStick + 1);
  await expect.poll(async () => (await consoleMetrics()).bottom).toBeLessThan(2);
});

test('Inspector: enfocar durante file:read no conserva un editor vacío', async () => {
  await holdIpcPayload('file:read', { path: 'backend/server.js' });
  try {
    await openPanelBackendEditor(false);
    await setEditorFocus('panel', 0, 0, 0);
    expect(await editorSnapshot('panel')).toMatchObject({
      exists: true,
      value: '',
      readOnly: true,
      active: true,
    });
  } finally {
    await releaseHeldIpc();
  }
  await waitForEditor('panel', 'function listarElementos');
  expect(await editorSnapshot('panel')).toMatchObject({
    value: fs.readFileSync(backendFile, 'utf8'),
    readOnly: false,
    active: true,
  });
});

test('Inspector: teclado real, Guardar, Ctrl+S, conflicto mtime, Recargar, Guardar encima y foco', async () => {
  await openPanelBackendEditor();
  const selector = editorSelector('panel');
  await clickViewElement('panel', selector);
  await expect.poll(async () => (await editorSnapshot('panel'))?.active).toBe(true);
  await typeViewText('panel', selector, 'entrada-panel');
  await typeViewText('panel', selector, 'linea-panel');
  let snapshot = await editorSnapshot('panel');
  expect(snapshot?.value).toContain('entrada-panel\nlinea-panel');
  expect(snapshot?.dirtyHidden).toBe(false);

  await clickViewElement('panel', '#backend-code .panel-savebar button:nth-of-type(1)');
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('entrada-panel\nlinea-panel');

  await appendEditorText('panel', 'atajo-panel');
  await pressViewCtrlS('panel');
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('atajo-panel');

  const beforeExternal = fs.readFileSync(backendFile, 'utf8');
  appendDisk(backendFile, '// cambio externo del panel\n');
  await appendEditorText('panel', '// valor local del panel');
  await clickViewElement('panel', '#backend-code .panel-savebar button:nth-of-type(1)');
  await expect.poll(async () => (await editorSnapshot('panel'))?.status).toBe(CONFLICT_MESSAGE);
  snapshot = await editorSnapshot('panel');
  expect(snapshot?.saveHidden).toBe(true);
  expect(snapshot?.reloadHidden).toBe(false);
  expect(snapshot?.reloadDisabled).toBe(true);
  const dirtyValue = snapshot?.value;
  await clickViewElement('panel', '#backend-code-toggle');
  expect(await panelEval<boolean>('document.getElementById("backend-code")?.hidden === true')).toBe(
    true,
  );
  await clickViewElement('panel', '#backend-code-toggle');
  await expect
    .poll(() => panelEval<boolean>('document.getElementById("backend-code")?.hidden === false'))
    .toBe(true);
  expect(await editorSnapshot('panel')).toMatchObject({
    value: dirtyValue,
    status: CONFLICT_MESSAGE,
    dirtyHidden: false,
  });
  await panelEval(
    `document.querySelector('#backend-code .panel-savebar button:nth-of-type(2)').click()`,
  );
  expect((await editorSnapshot('panel'))?.value).toBe(dirtyValue);

  await panelEval(`(() => {
    const editor = document.querySelector('#backend-code textarea.panel-editor');
    if (!(editor instanceof HTMLTextAreaElement)) return false;
    editor.value = ${JSON.stringify(beforeExternal)};
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await expect.poll(async () => (await editorSnapshot('panel'))?.reloadDisabled).toBe(false);
  await clickViewElement('panel', '#backend-code .panel-savebar button:nth-of-type(2)');
  await expect
    .poll(async () =>
      (await editorSnapshot('panel'))?.value.endsWith('// cambio externo del panel\n'),
    )
    .toBe(true);
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);

  appendDisk(backendFile, '// segundo cambio externo\n');
  await appendEditorText('panel', '// sobrescritura local');
  await clickViewElement('panel', '#backend-code .panel-savebar button:nth-of-type(1)');
  await expect.poll(async () => (await editorSnapshot('panel'))?.status).toBe(CONFLICT_MESSAGE);
  await clickViewElement('panel', '#backend-code .panel-savebar button:nth-of-type(3)');
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// sobrescritura local');

  await setEditorFocus('panel', 3, 12, 120);
  const before = await editorSnapshot('panel');
  const requestsBefore = await panelRequestCount();
  await triggerTraffic();
  await expect.poll(() => panelRequestCount()).toBeGreaterThan(requestsBefore ?? 0);
  await expect.poll(async () => (await editorSnapshot('panel'))?.active).toBe(true);
  const after = await editorSnapshot('panel');
  expect(after?.value).toBe(before?.value);
  expect(after?.selectionStart).toBe(before?.selectionStart);
  expect(after?.selectionEnd).toBe(before?.selectionEnd);
  expect(after?.scrollTop).toBe(before?.scrollTop);
});

test('Inspector desprendido: Ctrl+S, cancelar conserva vista y búfer; Guardar y Descartar cierran', async () => {
  await openPanelBackendEditor();
  await appendEditorText('panel', '// inspector desprendido');
  const originalId = await viewId('panel');
  expect(originalId).not.toBeNull();
  await clickViewElement('panel', '#panel-detach');
  await waitForHost(INSPECTOR_HOST_TITLE, true);
  expect(await viewId('panel')).toBe(originalId);
  expect((await editorSnapshot('panel'))?.value).toContain('// inspector desprendido');

  await clickViewElement('panel', editorSelector('panel'));
  await pressViewCtrlS('panel');
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// inspector desprendido');

  await appendEditorText('panel', '// cancelar inspector');
  await setEditorFocus('panel', 5, 15, 90);
  const dirtyValue = (await editorSnapshot('panel'))?.value;
  await closeHost(INSPECTOR_HOST_TITLE);
  await expect
    .poll(() =>
      panelEval<boolean>('document.getElementById("panel-close-guard")?.hidden === false'),
    )
    .toBe(true);
  await expect
    .poll(() => panelEval<boolean>('document.getElementById("panel-content")?.inert === true'))
    .toBe(true);
  await clickViewElement('panel', '#panel-close-cancel');
  await expect
    .poll(() => panelEval<boolean>('document.getElementById("panel-close-guard")?.hidden === true'))
    .toBe(true);
  await waitForHost(INSPECTOR_HOST_TITLE, true);
  expect(await viewId('panel')).toBe(originalId);
  expect((await editorSnapshot('panel'))?.value).toBe(dirtyValue);
  expect((await editorSnapshot('panel'))?.active).toBe(true);

  await closeHost(INSPECTOR_HOST_TITLE);
  await expect
    .poll(() =>
      panelEval<boolean>('document.getElementById("panel-close-guard")?.hidden === false'),
    )
    .toBe(true);
  await clickViewElement('panel', '#panel-close-save');
  await waitForHost(INSPECTOR_HOST_TITLE, false);
  expect(await viewId('panel')).toBe(originalId);
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// cancelar inspector');

  await clickViewElement('panel', '#panel-detach');
  await waitForHost(INSPECTOR_HOST_TITLE, true);
  await appendEditorText('panel', '// descartar inspector');
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(false);
  const savedDisk = fs.readFileSync(backendFile, 'utf8');
  await closeHost(INSPECTOR_HOST_TITLE);
  await expect
    .poll(() =>
      panelEval<boolean>('document.getElementById("panel-close-guard")?.hidden === false'),
    )
    .toBe(true);
  await clickViewElement('panel', '#panel-close-discard');
  await waitForHost(INSPECTOR_HOST_TITLE, false);
  expect(await viewId('panel')).toBe(originalId);
  await expect.poll(async () => (await editorSnapshot('panel'))?.dirtyHidden).toBe(true);
  expect((await editorSnapshot('panel'))?.value).not.toContain('// descartar inspector');
  expect(fs.readFileSync(backendFile, 'utf8')).toBe(savedDisk);
});

test('Mapa y detalle React: enfocar durante la carga asíncrona no conserva un editor vacío', async () => {
  const detail = page.locator('.map-detail-panel');
  const editor = detail.locator('textarea.info-editor');
  await holdIpcPayload('map-tool:command', { type: 'load-code', path: 'backend/server.js' });
  try {
    await openMapBackendEditor(false);
    await page.getByRole('button', { name: 'Ventana', exact: true }).click();
    await page.getByRole('menuitemcheckbox', { name: /Detalle del mapa/ }).click();
    await expect(detail).toBeVisible();
    const codeToggle = detail.locator('.map-info-section-toggle').filter({ hasText: 'Código' });
    if ((await codeToggle.getAttribute('aria-expanded')) !== 'true') await codeToggle.click();
    await expect(editor).toHaveCount(1);
    await expect
      .poll(() => editor.evaluate((node) => (node as HTMLTextAreaElement).readOnly))
      .toBe(true);
    await editor.focus();
    await expect(editor).toBeFocused();
    expect(await editor.inputValue()).toBe('');
    await setEditorFocus('map', 0, 0, 0);
    expect(await editorSnapshot('map')).toMatchObject({
      exists: true,
      value: '',
      readOnly: true,
      active: true,
    });
  } finally {
    await releaseHeldIpc();
  }
  const expected = fs.readFileSync(backendFile, 'utf8');
  await expect.poll(() => editor.inputValue()).toBe(expected);
  await expect
    .poll(() => editor.evaluate((node) => (node as HTMLTextAreaElement).readOnly))
    .toBe(false);
  await expect(editor).toBeFocused();
  await waitForEditor('map', 'function listarElementos');
  expect(await editorSnapshot('map')).toMatchObject({
    value: expected,
    readOnly: false,
    active: true,
  });
});

test('Mapa: la rueda sobre el editor desplaza el texto sin cambiar el zoom', async () => {
  await openMapBackendEditor();
  await zoomMapUntilTextVisible();
  await panMapCardIntoView(editorSelector('map'));
  await setEditorFocus('map', 0, 0, 80);
  const before = await editorSnapshot('map');
  expect(before?.scrollTop).toBe(80);
  const transformBefore = await mapEval<string>(
    'document.querySelector("#map-svg > g")?.style.transform ?? ""',
  );

  await wheelViewElement('map', editorSelector('map'), 180);

  await expect
    .poll(async () => (await editorSnapshot('map'))?.scrollTop ?? 0)
    .toBeGreaterThan(before?.scrollTop ?? 0);
  expect(
    await mapEval<string>('document.querySelector("#map-svg > g")?.style.transform ?? ""'),
  ).toBe(transformBefore);
});

test('Mapa: teclado real, botones sin burbujeo, Ctrl+S y foco/selección/scroll al redibujar', async () => {
  await openMapBackendEditor();
  const selector = editorSelector('map');
  await clickViewElement('map', selector);
  await expect.poll(async () => (await editorSnapshot('map'))?.active).toBe(true);
  await typeViewText('map', selector, 'entrada-mapa');
  await typeViewText('map', selector, 'linea-mapa');
  const snapshot = await editorSnapshot('map');
  expect(snapshot?.value).toContain('entrada-mapa\nlinea-mapa');
  expect(snapshot?.dirtyHidden).toBe(false);

  const selectedId = await selectedBackendMapNodeId();
  await instrumentMapClicks();
  await resetMapClicks();
  await clickViewElement('map', '#map-cards .info-save-run');
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('entrada-mapa\nlinea-mapa');
  await expectNoMapButtonBubble(selectedId);

  await appendEditorText('map', 'atajo-mapa');
  await pressViewCtrlS('map');
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('atajo-mapa');

  await appendEditorText('map', 'redibujado-mapa');
  await setEditorFocus('map', 4, 14, 110);
  const before = await editorSnapshot('map');
  expect(before?.active).toBe(true);
  const cardSelector = `.info-card[data-card-id="canvas:${selectedId}"]`;
  const cardTextBefore = await mapEval<string>(
    `document.querySelector(${JSON.stringify(cardSelector)})?.textContent ?? ''`,
  );
  await mapEval(
    `globalThis.__bdtFocusedMapEditor = document.querySelector('#map-cards textarea.info-editor')`,
  );
  await mapEval(`(() => {
    globalThis.__bdtE2eMapMutations = 0;
    const svg = document.getElementById('map-svg');
    if (svg === null) return false;
    globalThis.__bdtE2eMapObserver = new MutationObserver(() => {
      globalThis.__bdtE2eMapMutations += 1;
    });
    globalThis.__bdtE2eMapObserver.observe(svg, { childList: true, subtree: true, attributes: true });
    return true;
  })()`);
  await triggerTraffic();
  await expect
    .poll(() => mapEval<number>('globalThis.__bdtE2eMapMutations ?? 0'))
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      mapEval<string>(`document.querySelector(${JSON.stringify(cardSelector)})?.textContent ?? ''`),
    )
    .not.toBe(cardTextBefore);
  expect(
    await mapEval<boolean>(
      `globalThis.__bdtFocusedMapEditor === document.querySelector('#map-cards textarea.info-editor')`,
    ),
  ).toBe(true);
  await expect.poll(async () => (await editorSnapshot('map'))?.active).toBe(true);
  const after = await editorSnapshot('map');
  expect(after?.value).toBe(before?.value);
  expect(after?.cardId).toBe(before?.cardId);
  expect(after?.selectionStart).toBe(before?.selectionStart);
  expect(after?.selectionEnd).toBe(before?.selectionEnd);
  expect(after?.scrollTop).toBe(before?.scrollTop);
  await pressViewCtrlS('map');
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
});

test('Mapa: conflicto, Recargar/Guardar encima sin burbujeo, desprendido y cierre con Cancelar/Guardar', async () => {
  await openMapBackendEditor();
  appendDisk(backendFile, '// cambio externo del mapa\n');
  await expect.poll(async () => (await editorSnapshot('map'))?.exists).toBe(true);
  await expect
    .poll(async () => {
      const snapshot = await editorSnapshot('map');
      return (
        snapshot !== null &&
        !snapshot.readOnly &&
        snapshot.value.includes('function listarElementos')
      );
    })
    .toBe(true);
  await appendEditorText('map', '// valor local del mapa');
  await clickViewElement('map', '#map-cards .info-save-run');
  await expect.poll(async () => (await editorSnapshot('map'))?.status).toBe(CONFLICT_MESSAGE);
  const snapshot = await editorSnapshot('map');
  expect(snapshot?.saveHidden).toBe(true);
  expect(snapshot?.reloadHidden).toBe(false);
  expect(snapshot?.reloadDisabled).toBe(true);
  expect(snapshot?.overwriteHidden).toBe(false);
  const dirtyValue = snapshot?.value;

  await toggleMapCodeSection(snapshot?.cardId ?? null);
  await expect.poll(async () => (await editorSnapshot('map'))?.codeOpen).toBe(false);
  await toggleMapCodeSection(snapshot?.cardId ?? null);
  await expect.poll(async () => (await editorSnapshot('map'))?.codeOpen).toBe(true);
  expect(await editorSnapshot('map')).toMatchObject({
    value: dirtyValue,
    status: CONFLICT_MESSAGE,
    dirtyHidden: false,
  });

  await zoomMapUntilTextVisible();
  const selectedId = await selectedBackendMapNodeId();
  await instrumentMapClicks();
  await resetMapClicks();
  await mapEval(`document.querySelector('#map-cards .info-save-reload').click()`);
  expect((await editorSnapshot('map'))?.value).toBe(dirtyValue);
  expect((await editorSnapshot('map'))?.status).toBe(CONFLICT_MESSAGE);
  await expectNoMapButtonBubble(selectedId);

  await clickViewElement('map', '#map-cards .info-save-over');
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// valor local del mapa');
  await expectNoMapButtonBubble(selectedId);

  const baseContent = fs.readFileSync(backendFile, 'utf8');
  appendDisk(backendFile, '// recarga externa del mapa\n');
  const reloadedContent = fs.readFileSync(backendFile, 'utf8');
  await appendEditorText('map', '// valor previo a recargar');
  await clickViewElement('map', '#map-cards .info-save-run');
  await expect.poll(async () => (await editorSnapshot('map'))?.status).toBe(CONFLICT_MESSAGE);
  await zoomMapUntilTextVisible();
  await mapEval(`(() => {
    const editor = document.querySelector('textarea.info-editor');
    if (!(editor instanceof HTMLTextAreaElement)) return false;
    editor.value = ${JSON.stringify(baseContent)};
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`);
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
  await expect.poll(async () => (await editorSnapshot('map'))?.reloadDisabled).toBe(false);
  await resetMapClicks();
  await clickViewElement('map', '#map-cards .info-save-reload');
  await expect
    .poll(() => editorSnapshot('map'))
    .toMatchObject({
      value: reloadedContent,
      dirtyHidden: true,
    });
  await expectNoMapButtonBubble(selectedId);

  const originalId = await viewId('map');
  expect(originalId).not.toBeNull();
  await page.getByRole('button', { name: 'Ventana', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Desprender mapa', exact: true }).click();
  await waitForHost(MAP_HOST_TITLE, true);
  expect(await viewId('map')).toBe(originalId);

  await appendEditorText('map', '// mapa desprendido');
  await pressViewCtrlS('map');
  await expect.poll(async () => (await editorSnapshot('map'))?.dirtyHidden).toBe(true);
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// mapa desprendido');
  await appendEditorText('map', '// cierre del mapa');
  await setEditorFocus('map', 6, 16, 100);
  const detachedValue = (await editorSnapshot('map'))?.value;
  await closeHost(MAP_HOST_TITLE);
  await waitForHost(MAP_HOST_TITLE, false);
  expect(await viewId('map')).toBe(originalId);
  expect((await editorSnapshot('map'))?.value).toBe(detachedValue);

  const chromePage = await waitForWindowPage('#session');
  await chromePage.locator('#session').click();
  await chromePage.locator('#session-disconnect').click();
  await expect
    .poll(() => mapEval<boolean>('document.getElementById("map-close-guard")?.hidden === false'))
    .toBe(true);
  expect(await viewId('map')).toBe(originalId);
  await pressViewEscape('map');
  await expect
    .poll(() => mapEval<boolean>('document.getElementById("map-close-guard")?.hidden === true'))
    .toBe(true);
  expect(await viewId('map')).toBe(originalId);
  expect(await viewId('page')).not.toBeNull();
  expect((await editorSnapshot('map'))?.value).toBe(detachedValue);

  await chromePage.locator('#session').click();
  await chromePage.locator('#session-disconnect').click();
  await expect
    .poll(() => mapEval<boolean>('document.getElementById("map-close-guard")?.hidden === false'))
    .toBe(true);
  await clickViewElement('map', '#map-guard-save');
  await expect(page.getByText('Sin aplicación conectada', { exact: true })).toBeVisible();
  await expect.poll(() => viewId('map')).toBeNull();
  expect(fs.readFileSync(backendFile, 'utf8')).toContain('// cierre del mapa');
});
