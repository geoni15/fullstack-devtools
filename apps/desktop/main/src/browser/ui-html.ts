import { VISUAL_CSS } from '@bdt/protocol';

const SURFACE_TOKENS = `
:root {
  --bg: var(--bdt-bg);
  --panel: var(--bdt-surface);
  --panel-alt: var(--bdt-surface-2);
  --raised: var(--bdt-surface-3);
  --hover: var(--bdt-surface-4);
  --text: var(--bdt-ink);
  --muted: var(--bdt-ink-2);
  --faint: var(--bdt-ink-3);
  --accent: var(--bdt-blue);
  --accent-soft: color-mix(in srgb, var(--accent) 18%, var(--panel));
  --danger: var(--bdt-red);
  --canvas: var(--bdt-canvas);
  --rail: var(--bdt-rail);
  --success: var(--flow-receive);
  --warning: var(--flow-gateway);
  --server: var(--flow-server);
  --line: color-mix(in srgb, var(--muted) 32%, var(--panel));
  --line-strong: color-mix(in srgb, var(--muted) 52%, var(--panel));
  --row: color-mix(in srgb, var(--muted) 5%, var(--canvas));
  --row-alt: color-mix(in srgb, var(--muted) 8%, var(--canvas));
  --selection: color-mix(in srgb, var(--accent) 22%, var(--panel));
  --success-soft: color-mix(in srgb, var(--success) 16%, var(--panel));
  --warning-soft: color-mix(in srgb, var(--warning) 16%, var(--panel));
  --danger-soft: color-mix(in srgb, var(--danger) 16%, var(--panel));
  --server-soft: color-mix(in srgb, var(--server) 16%, var(--panel));
  --scrim: color-mix(in srgb, var(--canvas) 82%, transparent);
}
`;

const CHROME_CSS = `
${VISUAL_CSS}
${SURFACE_TOKENS}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: var(--bg); color: var(--text); font: 13px/1.4 "Segoe UI", system-ui, sans-serif; user-select: none; }
#bar { position: relative; display: flex; align-items: center; gap: 6px; height: 40px; margin-left: env(titlebar-area-x, 0px); width: env(titlebar-area-width, 100%); padding: 0 8px; background: var(--panel); -webkit-app-region: drag; }
#bar button, #bar input, #bar form, #session-popover { -webkit-app-region: no-drag; }
button { background: var(--raised); color: var(--text); border: 0; height: 26px; min-width: 26px; padding: 0 8px; font: inherit; cursor: pointer; }
button:disabled { color: var(--faint); background: var(--panel-alt); cursor: default; }
button:hover:not(:disabled) { background: var(--hover); }
button:focus-visible, input:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
#nav { flex: 1; min-width: 48px; display: flex; }
#url { width: 100%; min-width: 0; height: 28px; background: var(--canvas); color: var(--text); border: 0; padding: 0 9px; font: 12px var(--bdt-mono); user-select: text; }
#url:focus { background: var(--panel-alt); }
#bar button { flex: none; white-space: nowrap; }
#back, #forward, #reload { background: transparent; font-size: 18px; }
#bar button:hover:not(:disabled) { background: var(--hover); }
#inspect.is-on { background: var(--selection); color: var(--accent); font-weight: 600; }
#inspect.is-off { color: var(--muted); }
#tip-toggle { background: transparent; }
#tip-toggle.is-on { background: var(--selection); color: var(--text); }
#tip-toggle .key { margin-left: 6px; color: var(--accent); font-size: 11px; }
#loading { color: var(--accent); font-size: 11px; }
#message { color: var(--danger); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 180px; min-width: 0; font-size: 11px; }
#message:empty { display: none; }
#session-wrap { display: contents; }
#bar.is-session > :not(#session-wrap) { display: none; }
#session[aria-expanded='true'] { background: var(--selection); color: var(--text); }
#session-popover { flex: 1; min-width: 0; display: flex; align-items: center; gap: 4px; }
#session-items { display: flex; flex: 1; min-width: 0; gap: 5px; align-items: center; overflow-x: auto; scrollbar-width: none; }
.session-line { display: flex; gap: 5px; padding: 0 6px; color: var(--muted); white-space: nowrap; font-size: 12px; }
.session-line strong { color: var(--text); font-weight: 600; }
.session-line strong.is-on { color: var(--bdt-green); }
#session-disconnect { color: var(--danger); }
#session-items button { font-size: 12px; }
@media (max-width: 620px) {
  #bar { gap: 2px; padding: 0 4px; }
  #bar button { padding: 0 5px; }
  #bar.is-loading #nav { background: var(--accent); padding-bottom: 2px; }
  #loading { display: none; }
  #message { max-width: 20vw; }
}
@media (max-width: 380px) {
  #inspect { font-size: 11px; }
  #back, #forward, #reload { min-width: 20px; }
}

`;

export const BROWSER_CHROME_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
    <title>Navegador</title>
    <style>${CHROME_CSS}</style>
  </head>
  <body>
    <header id="bar">
      <button id="back" type="button" title="Atrás" aria-label="Atrás">&#8249;</button>
      <button id="forward" type="button" title="Adelante" aria-label="Adelante">&#8250;</button>
      <button id="reload" type="button" title="Recargar" aria-label="Recargar">&#8635;</button>
      <form id="nav" autocomplete="off">
        <input id="url" type="text" spellcheck="false" aria-label="Dirección" />
      </form>
      <button id="inspect" type="button" class="is-on" aria-pressed="true">Inspección activa</button>
      <button id="tip-toggle" type="button" aria-pressed="false" title="Procedencia temporal con Shift o permanente.">Procedencia<span class="key" id="tip-mode">Solo Shift</span></button>
      <span id="loading" role="status">Cargando…</span>
      <span id="message" role="status" aria-live="polite"></span>
      <div id="session-wrap">
        <button id="session" type="button" aria-expanded="false" aria-controls="session-popover">Sesión</button>
        <div id="session-popover" role="group" aria-label="Estado y acciones de la sesión" hidden>
          <button id="session-prev" type="button" aria-label="Acciones anteriores" hidden>‹</button>
          <div id="session-items">
          <button id="session-panel" type="button">Mostrar panel</button>
          <button id="session-panel-detach" type="button">Desprender panel</button>
          <button id="session-clear" type="button" disabled>Limpiar</button>
          <button id="session-disconnect" type="button" disabled>Desconectar</button>
          <div class="session-line"><span>Conexión</span><strong id="session-connected">Sin sesión</strong></div>
          <div class="session-line"><span>Captura</span><strong id="session-capture">Inactiva</strong></div>
          <div class="session-line"><span>Frontend</span><strong id="session-frontend">No lanzado</strong></div>
          <div class="session-line"><span>Backend</span><strong id="session-backend">No lanzado</strong></div>
          <div class="session-line"><span>Peticiones</span><strong id="session-requests">0</strong></div>
          </div>
          <button id="session-next" type="button" aria-label="Más acciones" hidden>›</button>
        </div>
      </div>
    </header>
  </body>
</html>`;

const PANEL_CSS = `
${VISUAL_CSS}
${SURFACE_TOKENS}
* { box-sizing: border-box; }
::-webkit-scrollbar { width: 10px; height: 10px; }
::-webkit-scrollbar-track { background: var(--canvas); }
::-webkit-scrollbar-thumb { background: var(--line-strong); }
::-webkit-scrollbar-thumb:hover { background: var(--hover); }
::-webkit-scrollbar-corner { background: var(--canvas); }
[hidden] { display: none !important; }
html, body { margin: 0; width: 100%; height: 100%; overflow: hidden; background: var(--bg); color: var(--text); font: 13px/1.45 "Segoe UI", system-ui, sans-serif; }
#panel { display: flex; flex-direction: row; width: 100%; height: 100%; }
#panel-content { display: flex; flex-direction: column; flex: 1; min-width: 0; height: 100%; }
#panel-resize { flex: none; width: 5px; height: 100%; padding: 0; border: 0; background: var(--line); cursor: col-resize; touch-action: none; -webkit-app-region: no-drag; }
#panel-resize:hover, #panel-resize.is-active { background: var(--accent); }
#panel-resize:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
body.is-panel-resizing, body.is-panel-resizing * { cursor: col-resize !important; user-select: none !important; }
body.is-detached #panel-resize { display: none; }
header { display: flex; align-items: center; gap: 6px; height: 40px; padding: 0 10px; background: var(--panel); flex: none; -webkit-app-region: drag; }
header button { -webkit-app-region: no-drag; }
header button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
body.is-detached header { margin-left: env(titlebar-area-x, 0px); width: env(titlebar-area-width, 100%); }
header strong { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 11px; letter-spacing: 0.04em; text-transform: uppercase; color: var(--accent); font-weight: 600; white-space: nowrap; }
.panel-header-action { flex: none; height: 24px; min-width: 24px; padding: 0 7px; background: var(--raised); color: var(--muted); border: 0; font: 10px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; cursor: pointer; }
.panel-header-action:hover { background: var(--hover); color: var(--text); }
#modes { display: flex; flex-wrap: wrap; gap: 2px; padding: 4px 8px; background: var(--rail); flex: none; }
.mode { flex: 1 1 auto; height: 26px; padding: 0 4px; background: transparent; color: var(--muted); border: 0; font: 10px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; cursor: pointer; }
.mode:hover { background: var(--hover); }
.mode:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.mode.is-on { background: var(--selection); color: var(--text); }
#normal-main { flex: 1; overflow-y: auto; padding: 10px 12px 16px; }
h1 { margin: 0 0 4px; font-size: 14px; font-weight: 600; color: var(--text); word-break: break-word; }
.sub { color: var(--muted); font-size: 11px; }
section { margin-top: 14px; }
h2 { margin: 0 0 5px; font-size: 10px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--faint); }
.value { color: var(--text); word-break: break-word; }
.note { color: var(--muted); font-size: 11px; margin-top: 3px; word-break: break-word; }
#runtime { display: flex; flex-direction: column; gap: 3px; padding: 7px 8px; background: var(--panel-alt); }
#runtime .head { display: flex; align-items: center; gap: 8px; }
#runtime-status { padding: 1px 6px; font-size: 10px; letter-spacing: 0.04em; background: var(--raised); color: var(--muted); }
#runtime-status.is-on { background: var(--success-soft); color: var(--success); }
#runtime-status.is-connecting { background: var(--accent-soft); color: var(--accent); }
#runtime-status.is-warn { background: var(--warning-soft); color: var(--warning); }
#runtime-message { color: var(--muted); font-size: 11px; word-break: break-word; }
.chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 12px; }
.chip { padding: 1px 6px; font-size: 10px; letter-spacing: 0.04em; background: var(--raised); color: var(--muted); }
.chip.runtime { background: var(--success-soft); color: var(--success); }
.chip.static { background: var(--accent-soft); color: var(--accent); }
.request { display: block; width: 100%; text-align: left; padding: 6px 8px; margin: 0 0 4px; background: var(--panel-alt); border: 0; font: inherit; color: inherit; cursor: pointer; }
.request:hover { background: var(--raised); }
.request.is-selected { background: var(--selection); }
.search { width: 100%; height: 24px; margin: 0 0 6px; padding: 0 8px; background: var(--canvas); color: var(--text); border: 0; font: 11px "Segoe UI", system-ui, sans-serif; outline: none; }
.search:focus { background: var(--panel-alt); }
.request .head { display: flex; gap: 8px; align-items: baseline; }
.method { font-weight: 700; font-size: 10px; color: var(--success); }
.method.post { color: var(--warning); }
.method.delete { color: var(--danger); }
.request .path { flex: 1; color: var(--text); word-break: break-all; }
.phase { padding: 1px 5px; font-size: 9px; letter-spacing: 0.05em; background: var(--raised); color: var(--muted); white-space: nowrap; }
.phase.background { background: var(--server-soft); color: var(--server); }
.phase.after-click { background: var(--success-soft); color: var(--success); }
.request .status { font-size: 10px; color: var(--muted); white-space: nowrap; }
.request.status-success .status { color: var(--success); }
.request.status-redirect .status, .request.status-informational .status, .request.status-pending .status { color: var(--warning); }
.request.status-client-error .status, .request.status-server-error .status, .request.status-network-error .status { color: var(--danger); }
.request .time { font-size: 10px; color: var(--faint); white-space: nowrap; font-family: "Cascadia Mono", Consolas, monospace; }
.request .backend-line { margin-top: 2px; color: var(--accent); font-size: 11px; word-break: break-all; }
.empty { color: var(--muted); font-style: italic; }
.code-head { display: flex; align-items: baseline; gap: 8px; margin-top: 6px; }
.code-file { font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; color: var(--accent); word-break: break-all; }
.code-link { padding: 0; background: none; border: 0; color: inherit; font: inherit; text-align: left; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; word-break: break-all; }
.code-link:hover { color: var(--accent); }
.request .backend-line .code-link { color: var(--accent); }
.request .backend-line .code-link:hover { color: var(--text); }
.code-range { margin-left: auto; font-size: 10px; color: var(--faint); white-space: nowrap; }
.code { margin-top: 4px; background: var(--canvas); overflow-x: auto; }
.code-toggle { flex: none; padding: 0; background: none; border: 0; color: var(--faint); font: inherit; font-size: 10px; letter-spacing: 0.06em; text-transform: uppercase; cursor: pointer; }
.code-toggle:hover { color: var(--accent); }
.panel-edit { padding: 4px; }
.panel-editor { display: block; width: 100%; height: 220px; padding: 4px 6px; background: var(--canvas); color: var(--text); border: 0; font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; line-height: 17px; white-space: pre; overflow: auto; resize: vertical; user-select: text; }
.panel-editor:focus { outline: 2px solid var(--accent); outline-offset: -2px; }
.panel-savebar { display: flex; align-items: center; gap: 6px; margin-top: 4px; flex-wrap: wrap; }
.panel-save { padding: 2px 6px; background: var(--raised); color: var(--text); border: 0; font: inherit; font-size: 10px; cursor: pointer; }
.panel-save:hover { background: var(--hover); }
.panel-save:disabled { color: var(--faint); cursor: default; }
.panel-dirty { color: var(--warning); font-size: 10px; }
.panel-edit-status { color: var(--danger); font-size: 10px; }
#panel-close-guard { position: fixed; inset: 0; z-index: 20; display: flex; align-items: center; justify-content: center; padding: 24px; background: color-mix(in srgb, var(--bg) 82%, transparent); }
.panel-close-dialog { width: min(520px, 100%); max-height: 100%; overflow: auto; padding: 18px; background: var(--panel); outline: 2px solid var(--accent); }
.panel-close-dialog h2 { margin: 0 0 8px; color: var(--text); font-size: 13px; }
.panel-close-dialog p { margin: 0 0 10px; color: var(--muted); }
.panel-close-paths { margin: 0 0 12px; padding: 8px 10px 8px 26px; background: var(--canvas); color: var(--text); font: 11px/1.5 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
.panel-close-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.panel-close-actions button { height: 28px; padding: 0 10px; background: var(--raised); color: var(--text); border: 0; font: 11px "Segoe UI", system-ui, sans-serif; cursor: pointer; }
.panel-close-actions button:hover { background: var(--hover); }
.panel-close-actions button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.panel-close-actions .is-primary { background: var(--accent); color: var(--bg); }
#panel-close-error { color: var(--danger); }
.code-note { padding: 5px 8px; color: var(--warning); font-size: 10px; background: var(--warning-soft); }
.seq { margin-top: 8px; }
.seq-item { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
.seq-time { flex: none; width: 54px; color: var(--faint); font-size: 10px; font-family: "Cascadia Mono", Consolas, monospace; }
.seq-tag { flex: none; width: 64px; color: var(--accent); font-size: 9px; letter-spacing: 0.05em; }
.seq-text { flex: 1; color: var(--text); font-size: 11px; word-break: break-word; }
.seq-item.is-ok .seq-tag { color: var(--success); }
.seq-item.is-error .seq-tag, .seq-item.is-error .seq-text { color: var(--danger); }
.body-head { margin-top: 10px; font-size: 10px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--faint); }
.body { margin-top: 3px; padding: 6px 8px; background: var(--canvas); color: var(--text); font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; line-height: 1.45; white-space: pre-wrap; word-break: break-word; max-height: 220px; overflow: auto; }
.body-note { margin-top: 3px; color: var(--faint); font-size: 10px; }
.tok-kw { color: #569cd6; }
.tok-ctl { color: #c586c0; }
.tok-str { color: #ce9178; }
.tok-num { color: #b5cea8; }
.tok-com { color: #6a9955; }
.tok-fn { color: #dcdcaa; }
.tok-type { color: #4ec9b0; }
.tok-var { color: #9cdcfe; }
.tok-lit { color: #569cd6; }
.tok-key { color: #9cdcfe; }
.tok-punc { color: var(--text); }
:root[data-theme='light'] .tok-kw, :root[data-theme='light'] .tok-lit { color: #0550ae; }
:root[data-theme='light'] .tok-ctl { color: #8250df; }
:root[data-theme='light'] .tok-str { color: #953800; }
:root[data-theme='light'] .tok-num { color: #0550ae; }
:root[data-theme='light'] .tok-com { color: #57606a; }
:root[data-theme='light'] .tok-fn { color: #6639ba; }
:root[data-theme='light'] .tok-type { color: #116329; }
:root[data-theme='light'] .tok-var, :root[data-theme='light'] .tok-key { color: #0550ae; }
#execution { padding: 6px 8px; background: var(--panel-alt); }
#execution-empty { color: var(--muted); font-size: 11px; font-style: italic; }
#breakpoints { margin-top: 3px; color: var(--success); font-size: 10px; }
.query { padding: 6px 8px; background: var(--panel-alt); margin-bottom: 4px; }
.query .head { display: flex; gap: 8px; align-items: baseline; }
.query .op { font-weight: 700; font-size: 10px; letter-spacing: 0.04em; color: var(--accent); }
.query .state { margin-left: auto; font-size: 10px; color: var(--muted); }
.query.is-observed .state { color: var(--success); }
.query .sql { margin-top: 4px; padding: 5px 7px; background: var(--canvas); color: var(--text); font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; line-height: 1.35; white-space: pre-wrap; word-break: break-word; max-height: 160px; overflow: auto; }
.query .meta { margin-top: 3px; color: var(--muted); font-size: 10px; word-break: break-word; }
.kv { display: flex; gap: 8px; padding: 2px 0; }
.kv .k { flex: none; width: 76px; color: var(--faint); font-size: 10px; letter-spacing: 0.04em; text-transform: uppercase; }
.kv .v { flex: 1; min-width: 0; color: var(--text); font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-word; }
.sql-result { margin-top: 5px; background: var(--canvas); }
.sql-result .result-head { display: flex; gap: 8px; align-items: baseline; padding: 4px 7px; background: var(--panel-alt); color: var(--faint); font-size: 10px; }
.sql-result .result-count { margin-left: auto; color: var(--success); white-space: nowrap; }
.sql-result .result-grid { max-height: 240px; overflow: auto; }
.sql-result table { border-collapse: collapse; width: 100%; font-family: "Cascadia Mono", Consolas, monospace; font-size: 11px; }
.sql-result th { position: sticky; top: 0; padding: 3px 7px; background: var(--raised); color: var(--accent); text-align: left; font-weight: 600; white-space: nowrap; }
.sql-result td { padding: 3px 7px; max-width: 240px; color: var(--text); vertical-align: top; white-space: pre-wrap; word-break: break-word; }
.sql-result tbody tr:nth-child(even) td { background: var(--row-alt); }
.sql-result td.is-null { color: var(--faint); font-style: italic; }
.sql-result .result-note { padding: 3px 7px; color: var(--faint); font-size: 10px; }
#note { margin-top: 12px; color: var(--warning); font-size: 11px; }
.footer { display: flex; align-items: center; gap: 8px; margin-top: 12px; }
#idle { padding: 4px 0; }
#idle p { margin: 0; color: var(--muted); font-size: 12px; }
.code-switch { flex: none; display: flex; align-items: center; justify-content: center; gap: 5px; }
.switch-track { position: relative; width: 22px; height: 12px; background: var(--line-strong); }
.switch-track::after { content: ""; position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; background: var(--text); }
.code-switch[aria-checked='true'] .switch-track { background: var(--accent); }
.code-switch[aria-checked='true'] .switch-track::after { left: 12px; background: var(--bdt-on-accent); }
body.code-mode #normal-main { display: none; }
body.code-mode #code-workspace { display: flex; }
body.map-open #code-workspace { display: none; }
#code-workspace { display: none; flex: 1; min-height: 0; flex-direction: column; background: var(--canvas); }
#code-toolbar { display: flex; align-items: center; gap: 4px; min-height: 34px; padding: 4px 6px; background: var(--rail); flex: none; }
#code-search { flex: 1; min-width: 90px; height: 24px; padding: 0 7px; background: var(--canvas); color: var(--text); border: 0; font: 11px "Segoe UI", system-ui, sans-serif; outline: none; user-select: text; }
#code-search:focus { outline: 2px solid var(--accent); outline-offset: -2px; }
#code-status { flex: none; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--faint); font-size: 10px; }
#code-columns { display: grid; grid-template-columns: minmax(180px, 46%) minmax(220px, 54%); flex: 1; min-height: 0; }
#code-tree-pane, #code-detail-pane { min-width: 0; min-height: 0; overflow: auto; }
#code-tree-pane { background: var(--panel-alt); }
#code-detail-pane { background: var(--canvas); }
#code-tree { padding: 4px 0 12px; font: 11px/1.5 "Cascadia Mono", Consolas, monospace; }
.code-tree-row { display: flex; align-items: flex-start; gap: 3px; min-height: 22px; padding: 1px 5px 1px 0; color: var(--text); }
.code-tree-row:hover { background: var(--raised); }
.code-tree-row.is-selected { background: var(--selection); }
.code-tree-row.is-match .code-tree-label { color: var(--accent); }
.code-tree-expander { border: 0; flex: none; width: 15px; height: 20px; padding: 0; background: transparent; color: var(--faint); font: 11px/20px "Cascadia Mono", Consolas, monospace; }
.code-tree-label { border: 0; flex: 1; min-width: 0; padding: 1px 0; background: transparent; color: inherit; font: inherit; text-align: left; white-space: pre-wrap; overflow-wrap: anywhere; }
.code-tree-tag { color: var(--accent); }
.code-tree-attr { color: var(--muted); }
.code-tree-text { color: var(--faint); font-style: italic; }
.code-tree-children { margin-left: 8px; }
#code-empty { padding: 8px; color: var(--muted); font-size: 11px; }
#code-node-summary { padding: 6px 8px; background: var(--panel-alt); color: var(--text); font: 11px/1.5 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
#code-actions { display: flex; flex-wrap: wrap; gap: 3px; padding: 5px 6px; background: var(--rail); }
#code-actions button, #code-toolbar button, #code-tabs button, #code-editor-bar button { height: 23px; padding: 0 6px; background: var(--raised); color: var(--muted); border: 0; font: 10px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
#code-actions button:hover, #code-toolbar button:hover, #code-tabs button:hover, #code-editor-bar button:hover { background: var(--hover); color: var(--text); }
#code-actions button:disabled { color: var(--faint); cursor: default; }
.code-move { display: flex; align-items: center; gap: 3px; color: var(--muted); font-size: 10px; }
.code-move input { width: 66px; height: 23px; padding: 0 5px; background: var(--canvas); color: var(--text); border: 0; font: 10px "Cascadia Mono", Consolas, monospace; }
#code-state { width: 90px; height: 23px; background: var(--raised); color: var(--muted); border: 0; font: 10px "Segoe UI", system-ui, sans-serif; }
#code-tabs { display: flex; gap: 2px; padding: 4px 6px 0; overflow-x: auto; background: var(--rail); flex: none; }
#code-tabs button { white-space: nowrap; background: transparent; }
#code-tabs button.is-on { background: var(--selection); color: var(--text); }
#code-panels { min-width: 0; }
.code-panel { padding: 7px 8px 16px; }
.code-panel h3 { margin: 10px 0 4px; color: var(--faint); font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; }
.code-panel h3:first-child { margin-top: 0; }
.code-box { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
.code-box-cell { padding: 4px; background: var(--panel-alt); color: var(--muted); font: 9px/1.5 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
.code-box-cell strong { display: block; color: var(--text); font-weight: 600; }
.code-rule { margin-bottom: 5px; background: var(--panel-alt); }
.code-rule-head { padding: 4px 6px; color: var(--accent); font: 10px/1.4 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
.code-rule-origin { display: block; margin-top: 2px; color: var(--faint); font-size: 9px; }
.code-property { display: grid; grid-template-columns: minmax(70px, 36%) minmax(0, 1fr); gap: 5px; width: 100%; padding: 3px 6px; background: var(--canvas); color: var(--text); border: 0; font: 10px/1.4 "Cascadia Mono", Consolas, monospace; text-align: left; cursor: text; }
.code-property:hover { background: var(--raised); }
.code-property.is-disabled { color: var(--faint); text-decoration: line-through; }
.code-property-name { color: var(--accent); overflow-wrap: anywhere; }
.code-property-value { color: var(--text); overflow-wrap: anywhere; }
.code-computed-search { width: 100%; height: 24px; margin-bottom: 5px; padding: 0 6px; background: var(--panel-alt); color: var(--text); border: 0; font: 10px "Cascadia Mono", Consolas, monospace; }
.code-list-row { display: grid; grid-template-columns: minmax(70px, 34%) minmax(0, 1fr); gap: 5px; padding: 3px 5px; background: var(--panel-alt); margin-bottom: 2px; color: var(--text); font: 10px/1.45 "Cascadia Mono", Consolas, monospace; overflow-wrap: anywhere; }
.code-list-row .muted { color: var(--muted); }
.code-html { margin: 0; padding: 7px; background: var(--panel-alt); color: var(--text); font: 10px/1.5 "Cascadia Mono", Consolas, monospace; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 360px; overflow: auto; user-select: text; }
#code-editor { padding: 6px; background: var(--panel-alt); }
#code-editor textarea { display: block; width: 100%; height: 170px; padding: 5px; background: var(--canvas); color: var(--text); border: 0; font: 10px/1.5 "Cascadia Mono", Consolas, monospace; resize: vertical; user-select: text; }
#code-editor-bar { display: flex; align-items: center; gap: 4px; margin-top: 4px; }
#code-editor-label { flex: 1; color: var(--muted); font-size: 10px; }
#code-error { padding: 4px 7px; color: var(--danger); background: var(--danger-soft); font-size: 10px; }
#code-evidence .query { margin-top: 5px; }
#code-evidence .request { margin-top: 4px; }
.code-evidence-note { padding: 5px 7px; margin-bottom: 7px; color: var(--warning); background: var(--warning-soft); font-size: 10px; }
.code-evidence-code { margin-top: 5px; padding: 6px; background: var(--panel-alt); max-height: 220px; overflow: auto; }
#code-workspace button:focus-visible, #code-workspace input:focus-visible, #code-workspace select:focus-visible, #code-workspace textarea:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
body.map-open #modes { display: none; }
#panel-content :focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
#panel-content .mode { font-size: 11px; letter-spacing: 0; }
#panel-content .mode.is-on { color: var(--accent); font-weight: 600; }
#panel-content .panel-header-action { font-size: 11px; }
#normal-main { min-height: 0; overflow-wrap: anywhere; }
#code-columns { overflow: auto; }
#code-toolbar { flex-wrap: wrap; }
#code-actions, #code-editor-bar, .code-move { flex-wrap: wrap; }
@media (max-width: 450px) {
  #code-columns { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(70px, 40%) minmax(90px, 1fr); }
  #code-status { max-width: 100%; }
  #panel-content header { gap: 2px; padding: 0 4px; }
  #panel-content header strong { display: none; }
  #panel-content header .code-switch { margin-right: auto; }
  #code-toolbar input { min-width: 55px; }
  #code-actions select, #code-actions input { max-width: 100%; }
  #normal-main { padding: 8px; }
  #code-tree-pane, #code-detail-pane { margin-top: 0; }
}
@media (max-width: 240px) {
  #panel-content header .code-switch span:first-child { display: none; }
  #panel-content header button { padding: 0 3px; }
  .kv { flex-direction: column; gap: 2px; padding: 5px 0; }
  .kv .k { width: auto; }
  #modes { padding: 4px; }
  #panel-content .panel-header-action { font-size: 10px; }
  #code-toolbar { gap: 3px; }
  #code-actions button, #code-toolbar button { white-space: normal; height: auto; min-height: 23px; }
  .code-move input { width: 56px; }
  #code-state { width: 100%; }
  #panel-close-guard { padding: 4px; }
  .panel-close-dialog { padding: 6px; }
  .panel-close-actions button { height: auto; padding: 6px; }
  #panel-content .mode { font-size: 10px; }
}
body.map-open main { display: none; }
#map { display: flex; flex-direction: column; flex: 1; min-height: 0; }
#map-bar { position: relative; z-index: 20; display: flex; align-items: center; gap: 4px; height: 40px; padding: 4px 8px; background: var(--rail); flex: none; flex-wrap: nowrap; -webkit-app-region: drag; }
#map-bar button, #map-bar input, #map-bar select, #map-bar label, #map-bar .map-popover { -webkit-app-region: no-drag; }
body.map-canvas-only #map-bar { margin-left: env(titlebar-area-x, 0px); width: env(titlebar-area-width, 100%); }
#map-search-wrap { position: relative; flex: 1 1 180px; min-width: 0; display: flex; }
#map-search { flex: 1; min-width: 0; height: 26px; background: var(--canvas); color: var(--text); border: 0; padding: 0 8px; font: 12px var(--bdt-ui); outline: none; user-select: text; }
#map-search:focus { background: var(--panel-alt); }
#map-results { position: absolute; top: 30px; left: 0; min-width: min(320px, 90vw); width: 100%; z-index: 30; max-height: 300px; overflow-y: auto; background: var(--rail); }
.map-result-empty { padding: 6px 7px; color: var(--muted); font-size: 11px; font-style: italic; background: var(--rail); }
#map-results .map-result { display: block; width: 100%; height: auto; text-align: left; padding: 5px 7px; background: var(--panel-alt); color: var(--text); border: 0; font: inherit; cursor: pointer; }
#map-results .map-result:hover { background: var(--raised); }
#map-results .map-result.is-selected { background: var(--selection); }
#map-results .map-result:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
#map-results .map-result .tag { display: block; color: var(--accent); font-size: 9px; letter-spacing: 0.04em; }
#map-results .map-result .name { display: block; margin-top: 1px; color: var(--text); font-size: 11px; word-break: break-word; }
#map-results .map-result .meta { display: block; margin-top: 1px; color: var(--faint); font-size: 10px; word-break: break-word; }
.map-paged-foot { padding: 4px 7px; color: var(--faint); font-size: 9px; letter-spacing: 0.02em; background: var(--rail); }
#map-scope, #map-order, #map-kind { display: flex; gap: 2px; flex: none; }
#map-scope button, #map-order button, #map-kind button { background: var(--panel-alt); }
#map-scope button.is-on, #map-order button.is-on, #map-kind button.is-on { background: var(--selection); color: var(--text); }
#map-bar button { height: 26px; min-width: 26px; padding: 0 7px; background: var(--raised); color: var(--muted); border: 0; font: 12px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; cursor: pointer; }
#map-bar button:hover { background: var(--hover); color: var(--text); }
#map-bar button.is-on, #map-bar button[aria-expanded='true'] { background: var(--selection); color: var(--text); }
#map-bar button:focus-visible, #map-bar select:focus-visible, #map-bar input:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
#map-bar select { height: 26px; max-width: 168px; background: var(--raised); color: var(--muted); border: 0; padding: 0 4px; font: 12px "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; cursor: pointer; outline: none; }
#map-bar select:hover { background: var(--hover); color: var(--text); }
#map-bar select:disabled { color: var(--faint); cursor: default; }
#map-compact-label { display: flex; align-items: center; gap: 4px; height: 26px; padding: 0 6px; background: var(--raised); color: var(--muted); font: 12px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.02em; cursor: pointer; flex: none; }
#map-compact-label:hover { background: var(--hover); color: var(--text); }
#map-compact { width: 12px; height: 12px; margin: 0; accent-color: var(--accent); cursor: pointer; }
.map-popover-wrap { position: static; flex: none; pointer-events: none; }
.map-popover-wrap > button { pointer-events: auto; }
.map-popover { position: absolute; top: 38px; right: 6px; max-height: calc(100vh - 46px); overflow: auto; z-index: 32; display: flex; flex-direction: column; gap: 8px; min-width: 250px; max-width: 340px; padding: 10px; background: var(--panel-alt); color: var(--text); pointer-events: none; }
.map-popover:not([hidden]) { pointer-events: auto; }
.map-popover h2 { margin: 0; color: var(--accent); font-size: 10px; letter-spacing: 0.08em; text-transform: uppercase; }
.map-popover label { display: flex; flex-direction: column; gap: 3px; color: var(--muted); font-size: 10px; letter-spacing: 0.04em; text-transform: uppercase; }
#map-bar .map-popover select { width: 100%; max-width: none; }
.map-popover .check-line { display: flex; flex-direction: row; align-items: center; gap: 6px; color: var(--text); font-size: 11px; letter-spacing: 0; text-transform: none; cursor: pointer; }
.map-popover .check-line input { width: 12px; height: 12px; margin: 0; accent-color: var(--accent); }
#map-more { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
#map-more:empty { display: none; }
#map-more #map-order, #map-more #map-scope { flex-wrap: wrap; width: 100%; }
#map-bar #map-order button, #map-bar #map-scope button { flex: 1 0 auto; white-space: nowrap; }
#map-more #map-compact-label { flex-direction: row; align-items: center; text-transform: none; }
#map-bar #map-filters-toggle { white-space: nowrap; }
#map-kind { flex-wrap: wrap; }
#map-bar #map-filters-toggle.is-on, #map-bar button.is-on { color: var(--accent); font-weight: 600; }
#map-bar #map-zoom-in, #map-bar #map-zoom-out { font-size: 16px; }
#map-bar #map-help-toggle { font-weight: 600; }
#map-help-popover { width: 340px; max-width: calc(100vw - 12px); color: var(--muted); font-size: 11px; line-height: 1.5; }
#map-help-popover p { margin: 0; }
#map-body { display: block; flex: 1; min-height: 0; width: 100%; }
body.map-canvas-only #map-stack, body.map-canvas-only #map-footer { display: none; }
#map-stack { display: flex; align-items: stretch; gap: 4px; padding: 5px 8px; background: var(--canvas); flex: none; overflow-x: auto; }
.stack-node { display: flex; flex-direction: column; gap: 1px; min-width: 132px; padding: 5px 10px; background: var(--panel-alt); color: var(--text); border: 0; font: inherit; text-align: left; cursor: pointer; }
.stack-node:hover { background: var(--raised); }
.stack-node:disabled { cursor: default; }
.stack-node:disabled:hover { background: var(--panel-alt); }
.stack-node.is-missing { background: color-mix(in srgb, var(--muted) 8%, var(--canvas)); color: var(--faint); cursor: default; }
.stack-node.is-missing:hover { background: color-mix(in srgb, var(--muted) 8%, var(--canvas)); }
.stack-node.is-runtime .tech { color: var(--success); }
.stack-node .tech { font-size: 12px; font-weight: 600; color: var(--text); white-space: nowrap; }
.stack-node.is-missing .tech { color: var(--faint); }
.stack-node .meta { font-size: 10px; color: var(--faint); white-space: nowrap; }
.stack-arrow { display: flex; align-items: center; justify-content: center; flex: none; width: 24px; color: var(--line-strong); font: 18px/1 "Segoe UI", system-ui, sans-serif; }
.stack-arrow.is-on { color: var(--success); }
.stack-hint { display: flex; align-items: center; margin-left: auto; padding-left: 10px; color: var(--faint); font-size: 10px; white-space: nowrap; }
#map-middleware { position: absolute; inset: 0; z-index: 2; overflow: hidden; pointer-events: none; }
#map-cards { position: absolute; inset: 0; z-index: 1; overflow: hidden; pointer-events: none; }
#map-cards-world { position: absolute; top: 0; left: 0; transform-origin: 0 0; pointer-events: none; }
#map-cards .info-card:focus-within { z-index: 10; }
#map-cards.is-zoom-out { visibility: hidden; }
#map-cards.is-zoom-out .info-card:focus-within { visibility: visible; }
#map-middleware-world { position: absolute; top: 0; left: 0; transform-origin: 0 0; pointer-events: none; }
.mw-grid { position: absolute; display: grid; justify-content: start; align-items: start; row-gap: 6px; pointer-events: none; }
.mw-title { display: flex; align-items: baseline; gap: 6px; padding: 0 2px 6px; color: var(--origin-json); font: 600 9px/1.2 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.08em; }
.mw-title-glyph { color: var(--origin-json); font-size: 11px; letter-spacing: 0; }
.mw-title-count { margin-left: auto; color: var(--faint); font-weight: 400; letter-spacing: 0.02em; }
.mw-empty { padding: 6px 2px; color: var(--faint); font-size: 10px; font-style: italic; }
.mw-card { padding: 5px 7px; background: var(--panel-alt); pointer-events: auto; user-select: text; -webkit-user-select: text; }
.mw-card:hover { background: var(--raised); }
.mw-card.is-response { background: var(--success-soft); }
.mw-card.is-response:hover { background: color-mix(in srgb, var(--success) 22%, var(--panel)); }
.mw-card.is-frontend { background: color-mix(in srgb, var(--accent) 8%, var(--panel)); }
.mw-card.is-frontend:hover { background: var(--accent-soft); }
.mw-card.is-backend { background: var(--server-soft); }
.mw-card.is-backend:hover { background: color-mix(in srgb, var(--server) 22%, var(--panel)); }
#map-middleware.is-zoom-out .mw-grid * { color: transparent !important; }
.mw-link-line { fill: none; stroke: var(--line-strong); stroke-width: 1; vector-effect: non-scaling-stroke; }
.mw-link-line.is-request { stroke: color-mix(in srgb, var(--accent) 45%, var(--panel)); }
.mw-link-line.is-response { stroke: color-mix(in srgb, var(--success) 45%, var(--panel)); }
#map-canvas { position: relative; width: 100%; height: 100%; min-width: 0; overflow: hidden; background: var(--canvas); }
#map-axis { position: absolute; top: 0; left: 0; right: 0; height: 22px; overflow: hidden; background: var(--canvas); pointer-events: none; z-index: 3; }
#map-axis .axis-label { position: absolute; top: 6px; left: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; color: var(--faint); font: 600 9px "Segoe UI", system-ui, sans-serif; letter-spacing: 0.1em; white-space: nowrap; }
#map-axis .axis-label.is-middleware { color: var(--origin-json); }
#map-axis .axis-grip { position: absolute; top: 0; bottom: 0; left: 0; width: 9px; background: transparent; pointer-events: auto; cursor: col-resize; touch-action: none; }
#map-axis .axis-grip::after { content: ""; position: absolute; top: 4px; bottom: 4px; left: 4px; width: 1px; background: var(--line-strong); }
#map-axis .axis-grip:hover, #map-axis .axis-grip.is-active { background: var(--hover); }
#map-axis .axis-grip:hover::after, #map-axis .axis-grip.is-active::after { background: var(--accent); }
body.is-column-resizing, body.is-column-resizing * { cursor: col-resize !important; user-select: none !important; }
#map-svg { display: block; width: 100%; height: 100%; cursor: grab; touch-action: none; }
#map-svg.is-panning { cursor: grabbing; }
#map-tip { position: absolute; z-index: 11; max-width: 420px; max-height: 420px; background: var(--canvas); pointer-events: none; }
#map-tip.is-frozen { pointer-events: auto; }
#map-tip-card { padding: 7px 8px; max-height: 420px; overflow: auto; }
#map-tip-block { position: absolute; top: 0; right: 0; z-index: 1; padding: 1px 6px; background: var(--warning); color: var(--bdt-on-accent); font: 600 9px/1.5 "Cascadia Mono", Consolas, monospace; letter-spacing: 0.06em; pointer-events: none; }
.info-card { display: flex; flex-direction: column; gap: 4px; color: var(--text); font: 11px/1.45 "Segoe UI", system-ui, sans-serif; word-break: break-word; user-select: text; -webkit-user-select: text; }
.info-head { display: flex; flex-direction: column; gap: 2px; }
.info-head-top { display: flex; align-items: baseline; gap: 6px; }
.info-expander { flex: none; width: 12px; height: 12px; padding: 0; background: transparent; color: var(--accent); border: 0; font: 10px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
.info-expander:hover { color: var(--text); }
.info-meta { margin-left: auto; color: var(--faint); font: 600 8px/1.2 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.04em; white-space: nowrap; }
.info-head.is-toggleable { cursor: pointer; }
.info-eyebrow { color: var(--muted); font: 600 9px/1.2 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.1em; text-transform: uppercase; }
.info-status { margin-left: auto; color: var(--muted); font: 9px/1.2 "Cascadia Mono", Consolas, monospace; }
.info-status.is-request { color: var(--accent); }
.info-status.is-response, .info-status.is-ok { color: var(--success); }
.info-status.is-warn { color: var(--warning); }
.info-status.is-error { color: var(--danger); }
.info-title { color: var(--text); font: 600 12px/1.3 "Segoe UI", system-ui, sans-serif; }
.info-sub { color: var(--muted); font: 10px/1.35 "Cascadia Mono", Consolas, monospace; }
.info-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.info-chip { padding: 0 4px; background: var(--raised); color: var(--accent); font: 600 9px/1.4 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.06em; }
.info-chip.is-runtime { background: var(--success-soft); color: var(--success); }
.info-chip.is-static { background: var(--accent-soft); color: var(--accent); }
.info-chip.is-recortado { background: var(--warning-soft); color: var(--warning); }
.info-chip.is-heurístico { background: var(--warning-soft); color: var(--warning); }
.info-rows { display: flex; flex-direction: column; gap: 3px; }
.info-row { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 6px; align-items: baseline; }
.info-label { color: var(--faint); font: 600 9px/1.3 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.08em; text-transform: uppercase; }
.info-value { color: var(--text); font: 11px/1.4 "Cascadia Mono", Consolas, monospace; white-space: pre-wrap; word-break: break-word; }
.info-sections { display: flex; flex-direction: column; gap: 3px; }
.info-section { background: var(--canvas); }
.info-toggle { display: flex; align-items: center; gap: 4px; width: 100%; height: 20px; padding: 0 5px; background: var(--panel-alt); color: var(--accent); font: 9px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.04em; text-align: left; cursor: pointer; }
.info-toggle:hover { background: var(--raised); color: var(--text); }
.info-caret { font-size: 10px; }
.info-body { margin: 0; padding: 5px 7px; color: var(--text); font: 12px/17px var(--bdt-mono); white-space: pre-wrap; word-break: break-word; max-height: 260px; overflow: auto; user-select: text; -webkit-user-select: text; }
.info-location { display: grid; grid-template-columns: 76px minmax(0, 1fr); gap: 6px; }
.info-footer { margin-top: 2px; }
.info-action { display: block; width: 100%; height: 22px; padding: 0 6px; background: var(--raised); color: var(--text); font: 10px/1 "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; }
.info-action:hover { background: var(--hover); }
.info-card.is-middleware .info-row { grid-template-columns: 58px minmax(0, 1fr); }
.info-card.is-middleware.is-frontend .info-row, .info-card.is-middleware.is-backend .info-row, .info-card.is-middleware.is-frontend .info-location, .info-card.is-middleware.is-backend .info-location { grid-template-columns: 96px minmax(0, 1fr); }
.info-card.is-middleware.is-frontend .info-eyebrow { color: var(--accent); }
.info-card.is-middleware.is-backend .info-eyebrow { color: var(--server); }
.info-card.is-middleware .info-eyebrow { color: var(--accent); }
.info-card.is-middleware.is-response .info-eyebrow { color: var(--success); }
.info-card.is-node { position: absolute; background: transparent; pointer-events: auto; }
.info-card.is-node .info-head { gap: 0; padding: 5px 8px 0 10px; }
.info-card.is-node .info-head-top { height: 12px; align-items: center; }
.info-card.is-node .info-eyebrow { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.info-card.is-node .info-title { height: 14px; font: 600 11px/14px "Segoe UI", system-ui, sans-serif; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.info-card.is-node .info-sub { height: 13px; font: 10px/13px "Segoe UI", system-ui, sans-serif; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.info-card.is-node.is-collapsed { overflow: hidden; }
.info-card.is-node.is-expanded { padding-bottom: 6px; }
.info-card.is-node > .info-chips, .info-card.is-node > .info-rows, .info-card.is-node > .info-sections, .info-card.is-node > .info-location, .info-card.is-node > .info-footer { padding: 0 8px 0 10px; }
.info-card.is-node .info-row, .info-card.is-node .info-location { grid-template-columns: 76px minmax(0, 1fr); }
.info-card.is-node.is-dimmed { opacity: 0.16; }
.info-card.is-node.is-selected .info-title { color: var(--text); }
#map-menu { position: absolute; z-index: 12; min-width: 170px; padding: 3px; background: var(--panel-alt); }
#map-menu button { display: block; width: 100%; height: 25px; padding: 0 8px; background: transparent; color: var(--text); border: 0; font: 11px/1 "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; }
#map-menu button:hover { background: var(--raised); color: var(--text); }
#map-status { position: absolute; left: 12px; top: 30px; right: 12px; font-size: 11px; pointer-events: none; z-index: 5; }
#map-status .box { display: inline-block; margin: 0 6px 4px 0; padding: 4px 7px; background: var(--raised); color: var(--muted); pointer-events: auto; }
#map-status .box.is-error { background: var(--danger-soft); color: var(--danger); }
#map-status .box.is-warn { background: var(--warning-soft); color: var(--warning); }
#map-status .box.is-empty { background: var(--panel-alt); color: var(--muted); }
#map-status .box .action { height: auto; margin-left: 8px; padding: 1px 6px; background: var(--selection); color: var(--text); border: 0; font: 9px "Segoe UI", system-ui, sans-serif; cursor: pointer; }
#map-status .box .action:hover { background: color-mix(in srgb, var(--accent) 30%, var(--panel)); color: var(--text); }
#map-close-guard { position: absolute; inset: 0; z-index: 14; display: flex; align-items: center; justify-content: center; background: var(--scrim); }
.guard-card { display: flex; flex-direction: column; gap: 8px; width: min(340px, 100%); max-height: 100%; overflow: auto; padding: 12px; background: var(--panel-alt); }
.guard-title { color: var(--text); font: 600 13px/1.3 "Segoe UI", system-ui, sans-serif; }
.guard-text { max-height: 180px; overflow: auto; color: var(--muted); font: 11px/1.45 "Cascadia Mono", Consolas, monospace; word-break: break-word; user-select: text; -webkit-user-select: text; }
.guard-actions { display: flex; flex-direction: column; gap: 4px; }
.guard-actions button { height: 26px; padding: 0 8px; background: var(--raised); color: var(--text); border: 0; font: 11px/1 "Segoe UI", system-ui, sans-serif; text-align: left; cursor: pointer; }
.guard-actions button:hover { background: var(--hover); color: var(--text); }
.info-edit { display: flex; flex-direction: column; gap: 4px; padding: 5px 7px; background: var(--canvas); }
.info-editor { width: 100%; min-width: 0; height: 220px; padding: 4px 6px; background: var(--bg); color: var(--text); border: 0; font: 10.5px/13px "Cascadia Mono", Consolas, monospace; white-space: pre; overflow: auto; resize: vertical; user-select: text; -webkit-user-select: text; }
.info-editor:focus { outline: 2px solid var(--accent); outline-offset: -2px; }
.info-savebar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.info-save { height: 20px; min-width: 0; padding: 0 6px; background: var(--raised); color: var(--text); border: 0; font: 9px/1 "Segoe UI", system-ui, sans-serif; cursor: pointer; }
.info-save:hover:not(:disabled) { background: var(--hover); color: var(--text); }
.info-dirty { color: var(--warning); font: 600 9px/1 "Segoe UI", system-ui, sans-serif; letter-spacing: 0.04em; }
.info-edit-status { color: var(--danger); font: 9px/1.3 "Segoe UI", system-ui, sans-serif; }
#map-results .code-link { display: inline; width: auto; height: auto; margin: 0; padding: 0; background: none; color: var(--accent); font: inherit; }
#map-results .code-link:hover { background: none; color: var(--text); }
#map-footer { flex: none; display: flex; align-items: center; gap: 4px 14px; max-height: 22vh; overflow: auto; padding: 4px 10px; background: var(--rail); color: var(--faint); font-size: 10px; flex-wrap: wrap; }
#map-busy { display: inline-flex; align-items: center; gap: 6px; color: var(--accent); }
#map-busy[hidden] { display: none; }
#map-busy .busy-bar { position: relative; display: inline-block; width: 26px; height: 2px; background: var(--line); overflow: hidden; }
#map-busy .busy-bar::after { content: ''; position: absolute; top: 0; left: 0; width: 40%; height: 100%; background: var(--accent); animation: map-busy 0.9s linear infinite; }
@keyframes map-busy { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
#map-footer .legend { display: flex; align-items: center; gap: 3px 10px; flex-wrap: wrap; }
#map-footer .key { display: inline-flex; align-items: center; gap: 4px; }
#map-footer .swatch { display: inline-block; width: 12px; height: 2px; }
#map-footer .swatch.send { background: var(--flow-send); }
#map-footer .swatch.receive { background: var(--flow-receive); }
#map-footer .swatch.gateway { background: var(--flow-gateway); }
#map-footer .swatch.server { background: var(--flow-server); }
#map-footer .swatch.read { background: var(--flow-read); }
#map-footer .swatch.write { background: var(--flow-write); }
#map-footer .dashed { color: var(--warning); }
#map-footer .faded { color: var(--faint); }
.flow-node { cursor: pointer; }
.flow-node .box { fill: var(--raised); }
.flow-node .bar { fill: var(--line-strong); }
.flow-node.is-runtime .box { fill: var(--success-soft); }
.flow-node.is-runtime .bar { fill: var(--flow-receive); }
.flow-node.is-both .box { fill: var(--selection); }
.flow-node.is-both .bar { fill: var(--flow-send); }
.flow-node .type { fill: var(--faint); font: 600 8px "Segoe UI", system-ui, sans-serif; letter-spacing: 0.1em; }
.flow-node .title { fill: var(--text); font: 600 11px "Segoe UI", system-ui, sans-serif; }
.flow-node .sub { fill: var(--muted); font: 10px "Segoe UI", system-ui, sans-serif; }
.flow-node .badge { fill: var(--success); font: 600 8px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
.flow-node .weight { fill: var(--faint); font: 600 8px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
.flow-node.is-hidden .title { fill: var(--muted); }
.flow-node.is-disabled .bar { fill: var(--line); }
.flow-node:hover .box { fill: var(--hover); }
.flow-node.is-selected .box { fill: var(--selection); }
.flow-node.is-selected .title { fill: var(--text); }
.flow-node.is-chain .box { fill: color-mix(in srgb, var(--accent) 14%, var(--panel)); }
.flow-node.is-dimmed { opacity: 0.16; }
.flow-node.is-table { cursor: default; }
.flow-node.is-table .head { fill: var(--raised); }
.flow-node.is-table .tag { fill: var(--faint); font: 600 8px "Segoe UI", system-ui, sans-serif; letter-spacing: 0.1em; }
.flow-node.is-table .count { fill: var(--success); font: 600 8px "Segoe UI", system-ui, sans-serif; text-anchor: end; }
.flow-node.is-table .note { fill: var(--faint); font: 9px "Segoe UI", system-ui, sans-serif; }
.flow-node.is-table .bar-mark.is-read { fill: var(--flow-read); }
.flow-node.is-table .bar-mark.is-write { fill: var(--flow-write); }
.flow-node .data-grid .grid-head { fill: var(--raised); }
.flow-node .data-grid .grid-gutter-head { fill: var(--rail); }
.flow-node .data-grid .grid-head-cell { fill: transparent; }
.flow-node .data-grid .grid-col-bg { fill: transparent; }
.flow-node .data-grid .data-grid-col:hover .grid-col-bg { fill: var(--raised); }
.flow-node .data-grid .data-grid-col.is-selected .grid-col-bg { fill: var(--selection); }
.flow-node .data-grid .grid-head-line { fill: var(--line-strong); }
.flow-node .data-grid .grid-sep { fill: var(--canvas); }
.flow-node .data-grid .grid-row { fill: var(--row); }
.flow-node .data-grid .grid-row.is-alt { fill: var(--row-alt); }
.flow-node .data-grid .grid-num { fill: var(--faint); font: 9px "Cascadia Mono", Consolas, monospace; text-anchor: end; }
.flow-node .data-grid .grid-name { fill: var(--text); font: 600 10.5px "Cascadia Mono", Consolas, monospace; }
.flow-node .data-grid .grid-cell { fill: var(--text); font: 10.5px "Cascadia Mono", Consolas, monospace; }
.flow-node .data-grid .grid-cell.is-null { fill: var(--faint); font-style: italic; }
.flow-node .data-grid .grid-cell.is-absent { fill: color-mix(in srgb, var(--muted) 55%, var(--canvas)); }
.flow-node .data-grid .grid-cell-picked { fill: var(--selection); }
.flow-node .data-grid .grid-cell-flash { fill: var(--accent-soft); }
.flow-node .data-grid .grid-hit { fill: transparent; cursor: pointer; }
.flow-node .data-grid .data-grid-col:hover .grid-head-cell { fill: var(--hover); }
.flow-node .data-grid .data-grid-col.is-selected .grid-head-cell { fill: var(--selection); }
.flow-node .data-grid .data-grid-col.is-selected .grid-name { fill: var(--text); }
.flow-node .data-grid .use { font: 600 8px "Segoe UI", system-ui, sans-serif; letter-spacing: 0.04em; }
.flow-node .data-grid .use.is-read { fill: var(--flow-read); }
.flow-node .data-grid .use.is-write { fill: var(--flow-write); }
.flow-node .data-grid .use.is-cond { fill: var(--accent); }
.flow-node .data-grid .use.is-muted { fill: var(--faint); }
.flow-node .data-grid .use.is-result { fill: var(--server); }
.flow-cell-route { fill: none; stroke: var(--flow-send); stroke-width: var(--flow-route-w, 2); }
.flow-cell-route.is-read { stroke-dasharray: 4 2; }
.flow-cell-route.is-write { stroke: var(--flow-write); }
.flow-cell-dot { fill: var(--flow-send); stroke: var(--canvas); stroke-width: 1; }
.flow-edge { fill: none; stroke: var(--line-strong); stroke-width: var(--flow-edge-w, 1.6); }
.flow-edge-hit { fill: none; stroke: transparent; stroke-width: var(--flow-hit-w, 12); pointer-events: stroke; }
.is-panning .flow-edge-hit { display: none; }
.flow-edge.is-send { stroke: var(--flow-send); }
.flow-edge.is-receive { stroke: var(--flow-receive); }
.flow-edge.is-gateway { stroke: var(--flow-gateway); }
.flow-edge.is-server { stroke: var(--flow-server); }
.flow-edge.is-neutral { stroke: var(--line-strong); }
.flow-edge.is-static-only { opacity: 0.55; }
.flow-edge.is-heuristic { stroke-dasharray: var(--flow-dash, 5 3); }
.flow-edge.is-lit { stroke-width: var(--flow-edge-lit-w, 2.4); }
.flow-edge.is-dimmed { opacity: 0.12; }
.flow-dir { fill: var(--muted); font: 700 11px "Segoe UI", system-ui, sans-serif; text-anchor: middle; dominant-baseline: middle; pointer-events: none; }
.flow-dir.is-send { fill: var(--flow-send); }
.flow-dir.is-receive { fill: var(--flow-receive); }
.flow-dir.is-dimmed { opacity: 0.12; }
.flow-node .time { fill: var(--faint); font: 9px "Cascadia Mono", Consolas, monospace; text-anchor: end; }
.flow-edge.is-bundle { stroke-width: var(--flow-edge-bundle-w, 1.8); }
#flow-arrow-send path { fill: var(--flow-send); }
#flow-arrow-receive path { fill: var(--flow-receive); }
#flow-arrow-gateway path { fill: var(--flow-gateway); }
#flow-arrow-server path { fill: var(--flow-server); }
#flow-arrow-neutral path { fill: var(--line-strong); }
#flow-arrow-cell path { fill: var(--flow-send); }
#flow-arrow-cell-write path { fill: var(--flow-write); }
#map-svg.is-zoom-out text { display: none; }
`;

const MAP_MARKUP = `<div id="map" hidden>
        <div id="map-bar">
          <div id="map-search-wrap">
            <input id="map-search" type="search" placeholder="Buscar en el mapa…" aria-label="Buscar en el mapa" spellcheck="false" />
            <div id="map-results" aria-label="Resultados del mapa" hidden></div>
          </div>
          <div id="map-order" role="group" aria-label="Orden del mapa">
            <button type="button" id="map-order-chrono" class="is-on" aria-pressed="true" title="Columnas por tipo en orden temporal">Cronológico</button>
            <button type="button" id="map-order-structural" aria-pressed="false" title="Columnas por tipo con filas ordenadas por archivo, línea y posición en el DOM">Estructural</button>
            <button type="button" id="map-order-hierarchy" aria-pressed="false" title="Árbol jerárquico por archivo: HTML, CSS/JS, controles, peticiones, backend y SQL">Jerárquico</button>
          </div>
          <label id="map-compact-label" title="Activada por defecto para ahorrar recursos. Cada nodo muestra tres líneas; desmárcala para desplegar tarjetas con todo el detalle."><input type="checkbox" id="map-compact" checked />Compacta</label>
          <div id="map-scope" role="group" aria-label="Alcance del tráfico">
            <button type="button" id="map-scope-all" aria-pressed="false" title="Todo el tráfico">Todo</button>
            <button type="button" id="map-scope-interacted" class="is-on" aria-pressed="true" title="Solo elementos con interacciones">Interacciones</button>
          </div>
          <div class="map-popover-wrap" id="map-filters-wrap">
            <button type="button" id="map-filters-toggle" aria-expanded="false" aria-controls="map-filters-popover" aria-haspopup="dialog">Filtros</button>
            <div id="map-filters-popover" class="map-popover" role="dialog" aria-label="Filtros del mapa" hidden>
              <h2>Operaciones SQL</h2>
          <div id="map-kind" role="group" aria-label="Operaciones SQL">
            <button type="button" id="map-kind-all" class="is-on" aria-pressed="true" title="Todas las tablas y celdas">Todas</button>
            <button type="button" id="map-kind-read" aria-pressed="false" title="Mostrar solo lecturas">Lecturas</button>
            <button type="button" id="map-kind-write" aria-pressed="false" title="Mostrar solo escrituras">Escrituras</button>
          </div>
              <label for="map-event">Evento</label>
              <select id="map-event" aria-label="Filtrar por evento" title="Atenúa los controles y las cadenas que no salen del evento elegido. Es una vista, no una relación causal.">
                <option value="">Todos los eventos</option>
              </select>
              <label id="map-event-only-label" class="check-line" title="Mostrar solo los nodos relacionados con el evento elegido."><input type="checkbox" id="map-event-only" />Ocultar el resto del mapa</label>
              <label for="map-status-filter">Estado HTTP</label>
              <select id="map-status-filter" aria-label="Filtrar por estado HTTP" title="Mostrar las cadenas de las peticiones con este estado.">
                <option value="">Todos los estados</option>
              </select>
            </div>
          </div>
          <button type="button" id="map-zoom-out" title="Alejar" aria-label="Alejar">−</button>
          <button type="button" id="map-zoom-in" title="Acercar" aria-label="Acercar">+</button>
          <button type="button" id="map-fit">Ajustar</button>
          <div class="map-popover-wrap" id="map-help-wrap">
            <button type="button" id="map-help-toggle" aria-expanded="false" aria-controls="map-help-popover" aria-haspopup="dialog" aria-label="Ayuda del mapa" title="Ayuda del mapa">?</button>
            <div id="map-help-popover" class="map-popover" role="dialog" aria-label="Opciones y ayuda del mapa" hidden>
              <div id="map-more"></div>
              <h2>Cómo leer el mapa</h2>
              <p>Selecciona un nodo para resaltar su cadena. Con el botón derecho, elige «Ver interacciones» para aislarla. Una celda SQL permite buscar ese valor en los datos JSON.</p>
              <p>Mantén Shift para ver el detalle. Pulsa Ctrl para fijarlo o soltarlo.</p>
            </div>
          </div>
        </div>
        <div id="map-stack" aria-label="Cadena de tecnologías"></div>
        <div id="map-body">
          <div id="map-canvas">
            <div id="map-axis" aria-hidden="true"></div>
            <svg id="map-svg" xmlns="http://www.w3.org/2000/svg"></svg>
            <div id="map-cards" aria-label="Tarjetas de los nodos del mapa">
              <div id="map-cards-world"></div>
            </div>
            <div id="map-middleware" hidden aria-label="Fila de intercambio: petición frontend, JSON y petición backend">
              <div id="map-middleware-world"></div>
            </div>
            <div id="map-tip" role="tooltip" hidden>
              <div id="map-tip-card"></div>
              <div id="map-tip-block" hidden>bloquear</div>
            </div>
            <div id="map-menu" role="menu" aria-label="Acciones del nodo" hidden></div>
            <div id="map-status"></div>
            <div id="map-close-guard" role="dialog" aria-label="Código sin guardar" hidden>
              <div class="guard-card">
                <div class="guard-title">Hay código sin guardar</div>
                <div class="guard-text" id="map-close-guard-text"></div>
                <div class="guard-actions">
                  <button id="map-guard-save" type="button">Guardar y cerrar</button>
                  <button id="map-guard-discard" type="button">Descartar y cerrar</button>
                  <button id="map-guard-cancel" type="button">Cancelar</button>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div id="map-footer">
          <span id="map-busy" hidden aria-live="polite"><span class="busy-bar"></span><span class="busy-label">Actualizando mapa…</span></span>
          <span id="map-stats"></span>
          <span class="legend">
            <span class="key"><span class="swatch send"></span>Envío</span>
            <span class="key"><span class="swatch receive"></span>Recibo</span>
            <span class="key"><span class="swatch gateway"></span>Gateway</span>
            <span class="key"><span class="swatch server"></span>Servidor</span>
            <span class="key"><span class="swatch read"></span>celda leída</span>
            <span class="key"><span class="swatch write"></span>celda escrita</span>
            <span class="key dashed">discontinua = heurística</span>
            <span class="key faded">atenuada = solo estática</span>
          </span>

        </div>
      </div>`;

export const INSPECTION_PANEL_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
    <title>Inspección</title>
    <style>${PANEL_CSS}</style>
  </head>
  <body>
    <div id="panel">
      <button type="button" id="panel-resize" role="separator" aria-label="Cambiar ancho del panel" aria-orientation="vertical" aria-valuemin="160" aria-valuemax="1200" aria-valuenow="320"></button>
      <div id="panel-content">
      <header>
        <strong>Inspección</strong>
        <button type="button" class="mode code-switch" id="code-mode" role="switch" aria-checked="false" aria-label="Alternar entre modo Normal y modo Código"><span>Normal</span><span class="switch-track" aria-hidden="true"></span><span>Código</span></button>
        <button type="button" class="panel-header-action" id="panel-detach" title="Desprender el panel">Desprender</button>
        <button type="button" class="panel-header-action" id="panel-attach" title="Reacoplar el panel" hidden>Reacoplar</button>
      </header>
      <div id="modes" role="tablist" aria-label="Modo de inspección">
        <button type="button" class="mode is-on" data-mode="html" role="tab">HTML/CSS</button>
        <button type="button" class="mode" data-mode="frontend" role="tab">Frontend</button>
        <button type="button" class="mode" data-mode="backend" role="tab">Backend</button>
        <button type="button" class="mode" data-mode="request" role="tab">JSON</button>
        <button type="button" class="mode" data-mode="database" role="tab">SQL</button>
      </div>
      <main id="normal-main">
        <div id="runtime">
          <div class="head">
            <span id="runtime-status">Node desconectado</span>
          </div>
          <div id="runtime-message"></div>
        </div>

        <div id="idle">
          <p id="idle-hint">Señala un elemento de la página.</p>
        </div>

        <div id="content" hidden>
          <h1 id="element">Elemento</h1>
          <div id="element-detail" class="sub"></div>

          <section id="sec-html">
            <h2>HTML/CSS</h2>
            <div id="html-selector" class="value">—</div>
            <div id="html-size" class="note"></div>
            <div id="html-rows"></div>
            <div id="html-empty" class="empty" hidden>
              Haz clic en un elemento para leer sus estilos calculados y sus atributos.
            </div>
          </section>

          <section id="sec-frontend">
            <h2>Frontend</h2>
            <div id="handler" class="value">—</div>
            <div id="handler-loc" class="note"></div>
            <div id="handler-code-wrap" hidden>
              <div class="code-head">
                <button class="code-toggle" id="handler-code-toggle" type="button" aria-expanded="false" hidden>▸ Código</button>
                <span class="code-file" id="handler-code-file"></span>
                <span class="code-range" id="handler-code-range"></span>
              </div>
              <div class="code" id="handler-code"></div>
            </div>
          </section>

          <section id="sec-requests">
            <h2>Peticiones</h2>
            <input
              id="request-search"
              class="search"
              type="search"
              placeholder="Filtrar por estado, método o ruta…"
              autocomplete="off"
              spellcheck="false"
              aria-label="Filtrar peticiones por estado"
            />
            <div id="requests"><div class="empty">Escuchando…</div></div>
          </section>

          <section id="sec-request">
            <h2>Petición</h2>
            <div id="endpoint" class="value">—</div>
            <div class="seq" id="sequence"></div>
            <div class="body-head" id="request-body-head" hidden>Enviado</div>
            <div class="body" id="request-body" hidden></div>
            <div class="body-head" id="response-body-head" hidden>Respuesta</div>
            <div class="body" id="response-body" hidden></div>
            <div class="body-note" id="bodies-note" hidden></div>
          </section>

          <section id="sec-backend">
            <h2>Backend</h2>
            <div id="backend" class="value"></div>
            <div id="backend-loc" class="note"></div>
            <div id="backend-code-wrap" hidden>
              <div class="code-head">
                <button class="code-toggle" id="backend-code-toggle" type="button" aria-expanded="false" hidden>▸ Código</button>
                <span class="code-file" id="backend-code-file"></span>
                <span class="code-range" id="backend-code-range"></span>
              </div>
              <div class="code" id="backend-code"></div>
            </div>
          </section>

          <section id="sec-sql">
            <h2>SQL</h2>
            <div id="queries"><div class="empty">—</div></div>
          </section>

          <section id="sec-execution">
            <h2>Ejecución</h2>
            <div id="execution" hidden>
              <div id="execution-loc" class="value"></div>
              <div id="breakpoints"></div>
              <div class="code-head">
                <button class="code-toggle" id="execution-code-toggle" type="button" aria-expanded="false" hidden>▸ Código</button>
                <span class="code-file" id="execution-code-file"></span>
                <span class="code-range" id="execution-code-range"></span>
              </div>
              <div class="code" id="execution-code"></div>
            </div>
            <div id="execution-empty">Sin ejecución observada.</div>
          </section>

          <div class="chips" id="evidence"></div>
          <div id="note" hidden></div>
          <div class="footer">
            <span class="sub" id="status"></span>
          </div>
        </div>
      </main>
      <div id="code-workspace">
        <div id="code-toolbar">
          <input id="code-search" type="search" placeholder="Buscar nodo…" autocomplete="off" spellcheck="false" aria-label="Buscar en el árbol DOM" />
          <button id="code-refresh" type="button" title="Actualizar el árbol DOM">Actualizar</button>
          <span id="code-status" role="status">Cargando DOM…</span>
        </div>
        <div id="code-columns">
          <section id="code-tree-pane" aria-label="Árbol DOM"><div id="code-tree"></div><div id="code-empty" hidden>Activa la inspección y abre una página para leer su DOM.</div></section>
          <section id="code-detail-pane" aria-label="Detalle del nodo">
            <div id="code-node-summary">Selecciona un nodo del árbol.</div>
            <div id="code-actions">
              <button type="button" data-code-action="highlight" disabled>Resaltar</button>
              <button type="button" data-code-action="scroll" disabled>Desplazar</button>
              <button type="button" data-code-action="edit-attribute" disabled>Atributo</button>
              <button type="button" data-code-action="edit-text" disabled>Texto</button>
              <button type="button" data-code-action="edit-html" disabled>HTML</button>
              <button type="button" data-code-action="duplicate" disabled>Duplicar</button>
              <button type="button" data-code-action="toggle-hidden" disabled>Ocultar</button>
              <button type="button" data-code-action="remove" disabled>Eliminar</button>
              <label class="code-move">Mover a <input id="code-parent-id" type="number" min="1" aria-label="ID del nodo padre" /> antes de <input id="code-before-id" type="number" min="1" aria-label="ID del nodo anterior" /></label>
              <button type="button" data-code-action="move" disabled>Mover</button>
              <select id="code-state" aria-label="Forzar estado CSS"><option value="">Forzar estado</option><option value="hover">:hover</option><option value="focus">:focus</option><option value="active">:active</option><option value="focus-within">:focus-within</option><option value="focus-visible">:focus-visible</option><option value="visited">:visited</option></select>
            </div>
            <div id="code-error" role="alert" hidden></div>
            <div id="code-editor" hidden>
              <textarea id="code-editor-input" spellcheck="false" aria-label="Valor para editar"></textarea>
              <div id="code-editor-bar"><span id="code-editor-label"></span><button id="code-editor-cancel" type="button">Cancelar</button><button id="code-editor-save" type="button">Aplicar</button></div>
            </div>
            <div id="code-tabs" role="tablist" aria-label="Detalle del nodo">
              <button type="button" class="is-on" data-code-tab="styles" role="tab">Estilos</button>
              <button type="button" data-code-tab="computed" role="tab">Computado</button>
              <button type="button" data-code-tab="listeners" role="tab">Eventos</button>
              <button type="button" data-code-tab="accessibility" role="tab">Accesibilidad</button>
              <button type="button" data-code-tab="html" role="tab">HTML</button>
              <button type="button" data-code-tab="evidence" role="tab">Evidencia</button>
            </div>
            <div id="code-panels">
              <div class="code-panel" data-code-panel="styles"><h3>Modelo de caja</h3><div id="code-box" class="code-box"></div><h3>Reglas que coinciden</h3><div id="code-rules"></div></div>
              <div class="code-panel" data-code-panel="computed" hidden><input id="code-computed-search" class="code-computed-search" type="search" placeholder="Filtrar propiedad computada…" aria-label="Filtrar estilos computados" /><div id="code-computed"></div></div>
              <div class="code-panel" data-code-panel="listeners" hidden><div id="code-listeners"></div></div>
              <div class="code-panel" data-code-panel="accessibility" hidden><div id="code-accessibility"></div></div>
              <div class="code-panel" data-code-panel="html" hidden><h3>HTML externo</h3><pre id="code-outer-html" class="code-html"></pre><h3>Ruta JavaScript</h3><pre id="code-js-path" class="code-html"></pre><button id="code-copy-path" type="button">Copiar ruta JavaScript</button></div>
              <div class="code-panel" id="code-evidence" data-code-panel="evidence" hidden><div class="code-evidence-note">La selección del DOM no registra un clic. Las peticiones de fondo no demuestran causalidad.</div><div id="code-evidence-content"></div></div>
            </div>
          </section>
        </div>
      </div>
      </div>
    </div>
    <div id="panel-close-guard" role="dialog" aria-modal="true" aria-labelledby="panel-close-title" hidden>
      <div class="panel-close-dialog">
        <h2 id="panel-close-title">Hay cambios sin guardar</h2>
        <p>Guarda o descarta los cambios del inspector antes de continuar.</p>
        <ul class="panel-close-paths" id="panel-close-paths"></ul>
        <p id="panel-close-error" role="alert" hidden></p>
        <div class="panel-close-actions">
          <button type="button" class="is-primary" id="panel-close-save">Guardar y continuar</button>
          <button type="button" id="panel-close-discard">Descartar y continuar</button>
          <button type="button" id="panel-close-cancel">Cancelar</button>
        </div>
      </div>
    </div>
  </body>
</html>`;

export const UNIFIED_HTML = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
    <title>Mapa de flujo</title>
    <style>${PANEL_CSS}
body { display: flex; flex-direction: column; height: 100vh; }
#map { flex: 1; min-height: 0; }
#map-svg, #map-svg * { user-select: none; -webkit-user-select: none; }
    </style>
  </head>
  <body>
    ${MAP_MARKUP}
  </body>
</html>`;
