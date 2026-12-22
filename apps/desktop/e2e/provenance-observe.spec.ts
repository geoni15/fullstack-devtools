import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron, type ElectronApplication, type Page } from 'playwright';
import { expect, test } from '@playwright/test';
import { freePort, sleep, startServer, waitFor } from './server-utils';

const appDir = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

interface ViewContents {
  isDestroyed(): boolean;
  getURL(): string;
  getTitle(): string;
  executeJavaScript(code: string): Promise<unknown>;
  debugger: { sendCommand(method: string, params: unknown): Promise<unknown> };
}

let electronApp: ElectronApplication;
let page: Page;
let baseDir = '';
let workspaceDir = '';
let frontendUrl = '';
let backendPort = 0;
const logs: string[] = [];

test.beforeAll(async () => {
  baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bdt-obs-'));
  workspaceDir = path.join(baseDir, 'proyecto');
  fs.mkdirSync(path.join(workspaceDir, 'src'), { recursive: true });
  fs.mkdirSync(path.join(workspaceDir, 'backend'), { recursive: true });
  fs.writeFileSync(path.join(workspaceDir, 'README.md'), '# Observacion\n', 'utf8');
  fs.writeFileSync(path.join(workspaceDir, 'src', 'main.js'), 'export const X = 1;\n', 'utf8');

  backendPort = await freePort();
  const backendUrl = `http://127.0.0.1:${String(backendPort)}`;
  const pgDir = path.join(workspaceDir, 'backend', 'node_modules', 'pg');
  fs.mkdirSync(pgDir, { recursive: true });
  fs.writeFileSync(
    path.join(pgDir, 'index.js'),
    [
      'class Client {',
      '  query(sql) {',
      '    return { rows: [{ id: 39, saldo: 1234 }], sql };',
      '  }',
      '}',
      'module.exports = { Client };',
      '',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(workspaceDir, 'backend', 'server.js'),
    [
      "const http = require('node:http');",
      "const { Client } = require('pg');",
      'const db = new Client();',
      'function listarSaldos(peticion, respuesta) {',
      "  const resultado = db.query('SELECT id, saldo FROM saldos WHERE id = $1');",
      "  respuesta.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': peticion.headers.origin || '*' });",
      '  respuesta.end(JSON.stringify({ saldos: resultado.rows }));',
      '}',
      'const rutas = new Map();',
      "const app = { get(ruta, manejador) { rutas.set('GET ' + ruta, manejador); } };",
      "app.get('/api/saldos', listarSaldos);",
      'const servidor = http.createServer((peticion, respuesta) => {',
      "  if (peticion.method === 'OPTIONS') { respuesta.writeHead(204, { 'Access-Control-Allow-Origin': peticion.headers.origin || '*', 'Access-Control-Allow-Headers': 'authorization', 'Access-Control-Allow-Methods': 'GET, OPTIONS' }); respuesta.end(); return; }",
      "  const manejador = rutas.get(peticion.method + ' ' + peticion.url);",
      '  if (manejador) { manejador(peticion, respuesta); return; }',
      "  respuesta.writeHead(404); respuesta.end('no encontrado');",
      '});',
      "servidor.listen(Number(process.env.PORT), '127.0.0.1', () => { console.log('backend listo'); });",
      '',
    ].join('\n'),
    'utf8',
  );

  const appScript = `
async function cargar() {
  const respuesta = await fetch('${backendUrl}/api/saldos');
  const datos = await respuesta.json();
  const saldo = datos.saldos[0].saldo;
  document.getElementById('celda').textContent = 'RD$' + saldo.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
setTimeout(function () { void cargar(); }, 300);
`;
  const frontend = http.createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (pathname === '/app.js') {
      response.writeHead(200, { 'Content-Type': 'text/javascript' });
      response.end(appScript);
      return;
    }
    if (pathname === '/favicon.ico') {
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8" /><title>Observacion</title></head>
<body><div class="table-wrap"><table><tbody><tr><td id="celda">RD$0.00</td></tr></tbody></table></div>
<script src="/app.js"></script></body></html>`);
  });
  const frontendPort = await startServer(frontend);
  frontendUrl = `http://127.0.0.1:${String(frontendPort)}`;

  const env: Record<string, string> = { BDT_LOG_LEVEL: 'debug' };
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined && key !== 'BDT_LOG_LEVEL') env[key] = value;
  }
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VITE_DEV_SERVER_URL;

  electronApp = await electron.launch({
    args: [appDir, `--user-data-dir=${path.join(baseDir, 'user-data')}`],
    env,
  });
  const proc = electronApp.process();
  proc.stdout?.on('data', (chunk: Buffer) => logs.push(chunk.toString()));
  proc.stderr?.on('data', (chunk: Buffer) => logs.push(chunk.toString()));
  page = await electronApp.firstWindow();
  await expect(page.getByRole('button', { name: 'Archivo', exact: true })).toBeVisible();
  await electronApp.evaluate(async ({ dialog }, rootPath: string) => {
    const stubbed = dialog as unknown as {
      showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }>;
    };
    stubbed.showOpenDialog = async () => ({ canceled: false, filePaths: [rootPath] });
  }, workspaceDir);
});

test.afterAll(async () => {
  fs.writeFileSync(path.join(baseDir, 'main.log'), logs.join(''), 'utf8');
  const relevant = logs
    .join('')
    .split('\n')
    .filter((line) => /Procedencia|procedencia|Cadena de procedencia|Mapa de flujo|backend listo/.test(line));
  fs.writeFileSync(path.join(baseDir, 'provenance.log'), relevant.join('\n'), 'utf8');
  if (electronApp !== undefined) await electronApp.close();
  fs.rmSync(baseDir, { recursive: true, force: true });
});

function panelEval<T>(source: string): Promise<T | null> {
  return electronApp.evaluate(async ({ BrowserWindow }, code: string) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const contents = (child as unknown as { webContents?: ViewContents }).webContents;
        if (!contents || contents.isDestroyed() || contents.getTitle() !== 'Inspección') continue;
        return contents.executeJavaScript(code);
      }
    }
    return null;
  }, source) as Promise<T | null>;
}

function panelText(selector: string): Promise<string | null> {
  return panelEval<string | null>(
    `document.querySelector(${JSON.stringify(selector)})?.textContent ?? null`,
  );
}

function hoverPageElement(selector: string): Promise<void> {
  return electronApp.evaluate(async ({ BrowserWindow }, target: string) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const contents = (child as unknown as { webContents?: ViewContents }).webContents;
        if (!contents || contents.isDestroyed() || !contents.getURL().startsWith('http')) continue;
        win.show();
        win.focus();
        const point = (await contents.executeJavaScript(
          `(() => { const el = document.querySelector(${JSON.stringify(target)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`,
        )) as { x: number; y: number } | null;
        if (point === null) throw new Error(`No se encontró ${target}`);
        await contents.debugger.sendCommand('Input.dispatchMouseEvent', {
          type: 'mouseMoved',
          x: point.x,
          y: point.y,
        });
        return;
      }
    }
    throw new Error('No hay página inspeccionada.');
  }, selector);
}

test('observa la procedencia de una celda de moneda', async () => {
  test.setTimeout(120_000);
  await page.getByRole('button', { name: 'Archivo', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Abrir proyecto…', exact: true }).click();
  await page.getByTestId('tab-app').click();
  await expect(page.getByTestId('app-connect-form')).toBeVisible();
  await page.getByTestId('frontend-url').fill('http://127.0.0.1');
  await page.getByTestId('frontend-port').fill(String(new URL(frontendUrl).port));
  await page.getByTestId('backend-url').fill('http://127.0.0.1');
  await page.getByTestId('backend-port').fill(String(backendPort));
  await page.getByTestId('backend-command').fill('node backend/server.js');
  await page.getByTestId('connect-submit').click();

  await waitFor(
    () => panelText('#runtime-status').then((t) => t === 'Node conectado'),
    'inspector ON',
    25_000,
  );
  await waitFor(
    () =>
      electronApp.evaluate(async ({ BrowserWindow }) => {
        for (const win of BrowserWindow.getAllWindows()) {
          for (const child of win.contentView.children) {
            const c = (child as unknown as { webContents?: ViewContents }).webContents;
            if (c && !c.isDestroyed() && c.getURL().startsWith('http')) {
              return c.executeJavaScript('document.getElementById("celda")?.textContent ?? ""');
            }
          }
        }
        return '';
      }).then((t) => String(t).includes('1,234.00')),
    'celda con RD$1,234.00',
    25_000,
  );

  // Hover en modo html (por defecto): el mapa debe acumular procedencia igualmente.
  // Regresión: antes el modo html no registraba nada y «Ver interacciones» no
  // alcanzaba el SQL de la celda.
  const before = logs.join('').split('\n').filter((l) => /Cadena de procedencia registrada/.test(l)).length;
  await hoverPageElement('#celda');
  await waitFor(
    async () =>
      logs.join('').split('\n').filter((l) => /Cadena de procedencia registrada/.test(l)).length > before,
    'cadena de procedencia registrada en modo html',
    25_000,
  );
  const htmlChain = logs
    .join('')
    .split('\n')
    .filter((l) => /Cadena de procedencia registrada/.test(l))
    .pop();
  expect(htmlChain).toContain('RD$1,234.00');
  expect(htmlChain).toContain('/api/saldos');

  // Cambiar a modo backend y volver a hacer hover.
  await panelEval('document.querySelector(\'.mode[data-mode="backend"]\')?.click()');
  await sleep(500);
  await hoverPageElement('#celda');
  await sleep(2500);
  await hoverPageElement('#celda');
  await sleep(2500);

  const cellText = await electronApp.evaluate(async ({ BrowserWindow }) => {
    for (const win of BrowserWindow.getAllWindows()) {
      for (const child of win.contentView.children) {
        const c = (child as unknown as { webContents?: ViewContents }).webContents;
        if (c && !c.isDestroyed() && c.getURL().startsWith('http')) {
          return c.executeJavaScript('document.getElementById("celda")?.textContent ?? ""');
        }
      }
    }
    return '';
  });
  expect(String(cellText)).toContain('1,234.00');
});