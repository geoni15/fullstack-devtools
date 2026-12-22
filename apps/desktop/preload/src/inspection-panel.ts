import { ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  BROWSER_PANEL_CHANNELS,
  SHELL_CHANNELS,
  ELEMENT_STYLE_GROUPS,
  ERROR_CODES,
  INSPECTION_MODES,
  IPC_CHANNELS,
  elementSelectorLabel,
  elementSizeLabel,
  elementStyleGroups,
  formatClock,
  handlerLabel,
  handlerProfileTags,
  normalizeSearchText,
  requestStatusView,
  sortSequenceSteps,
  stripQuery,
  type SequenceStep,
  type CapturedBody,
  type FileContent,
  type FileSaveResult,
  type InspectionCard,
  type InspectionCodeBlock,
  type InspectionCodeCommand,
  type InspectionCodeDetail,
  type InspectionCodeTreeNode,
  type InspectionCodePseudoState,
  type InspectionCodeTreeResult,
  type InspectionElementInfo,
  type InspectionExecution,
  type InspectionMode,
  type InspectionPanelState,
  type InspectionRequest,
  type InspectionRuntime,
  type InspectionSqlQuery,
  type InspectionSqlResult,
  type IpcResult,
  type ShellPreferences,
  type ShellState,
} from '@bdt/protocol';
import { codeLink } from './code-link';
import {
  codeNeedsLoad,
  createCodeBuffer,
  dirtyCodePaths,
  discardCodeBuffer,
  editCodeBuffer,
  failCodeBufferLoad,
  failCodeBufferSave,
  loadCodeBufferValue,
  saveCodeBufferValue,
  type CodeBuffer,
} from './code-buffer';
import { createCodeEditor, syncCodeEditorView, type CodeEditorView } from './code-editor';
import {
  createHighlightState,
  highlightLine,
  type HighlightLanguage,
  type HighlightToken,
} from './highlight';
import { createShellPreferencesController } from './shell-preferences';

const MAX_BODY_LINES = 240;

let currentCard: InspectionCard | null = null;
let currentRuntime: InspectionRuntime = { status: 'off', port: null, message: null };
let currentMode: InspectionMode = 'html';
let codeMode = false;
let codeRootId: number | null = null;
let codeSelectedId: number | null = null;
let codeCurrentDetail: InspectionCodeDetail | null = null;
let codeCurrentNode: InspectionCodeTreeNode | null = null;
let codeLoadSequence = 0;
let codeEvidenceCardId: string | null = null;
const codeNodes = new Map<number, InspectionCodeTreeNode>();
const codeExpanded = new Set<number>();
const shellPreferences = createShellPreferencesController({
  onShellState: (state) => {
    const detached = state.tools.inspector.detached;
    document.body.classList.toggle('is-detached', detached);
    element('panel-attach').hidden = !detached;
    element('panel-detach').hidden = detached;
    const resize = element<HTMLButtonElement>('panel-resize');
    resize.tabIndex = detached ? -1 : 0;
  },
});

const MODE_HINT: Record<InspectionMode, string> = {
  html: 'Señala un elemento para ver su tamaño y sus estilos calculados.',
  frontend: 'Señala un elemento para ver su manejador y el código disponible.',
  backend: 'Señala un elemento para consultar la petición y su ruta.',
  request: 'Señala un elemento para consultar los datos JSON asociados.',
  database: 'Señala un elemento para consultar el SQL estático y observado de su ruta.',
};

// Cada modo enseña solo su categoría; el resto de secciones se oculta, no se atenúa.
const MODE_SECTIONS: Record<InspectionMode, readonly string[]> = {
  html: ['sec-html'],
  frontend: ['sec-frontend'],
  backend: ['sec-backend', 'sec-execution'],
  request: ['sec-requests', 'sec-request'],
  database: ['sec-sql'],
};

function applyModeSections(mode: InspectionMode): void {
  const visible = MODE_SECTIONS[mode];
  document.querySelectorAll<HTMLElement>('#content > section').forEach((section) => {
    section.hidden = !visible.includes(section.id);
  });
}

function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) {
    throw new Error(`Falta el elemento ${id} en el panel de inspección.`);
  }
  return found as T;
}

function statusLabel(card: InspectionCard): string {
  switch (card.status) {
    case 'resolving':
      return 'Resolviendo…';
    case 'listening':
      return 'Escuchando…';
    default:
      return card.requests.length === 0
        ? 'Sin peticiones'
        : `${String(card.requests.length)} peticiones`;
  }
}

const PHASE_LABEL: Record<InspectionRequest['phase'], string> = {
  background: 'FONDO',
  'after-click': 'CLIC',
};

function stepEndLine(
  card: InspectionCard,
  file: string,
  line: number,
  fallback: InspectionCodeBlock | null,
): number | null {
  if (
    card.backend !== null &&
    card.backend.file === file &&
    card.backend.line <= line &&
    line <= card.backend.endLine
  ) {
    return card.backend.endLine;
  }
  if (fallback !== null && fallback.file === file && fallback.startLine <= line) {
    return fallback.endLine;
  }
  return null;
}

function backendObserved(card: InspectionCard, request: InspectionRequest): boolean | null {
  if (request.backend === null) return null;
  if (card.execution === null) return false;
  const method = request.method.toUpperCase();
  const path = stripQuery(request.path);
  return card.execution.breakpoints.some(
    (breakpoint) =>
      breakpoint.method.toUpperCase() === method &&
      (breakpoint.path === path || breakpoint.path === request.path),
  );
}

function matchesRequestFilter(card: InspectionCard, request: InspectionRequest): boolean {
  const query = normalizeSearchText(element<HTMLInputElement>('request-search').value.trim());
  if (query === '') return true;
  const status = requestStatusView({
    statusCode: request.statusCode,
    outcome: request.outcome,
    backendObserved: backendObserved(card, request),
  });
  const parts = [
    status.search,
    request.method,
    request.path,
    request.initiatorFunction,
    request.backend?.file,
    request.backend?.handlerName,
  ];
  return parts.some(
    (part) => part !== null && part !== undefined && normalizeSearchText(part).includes(query),
  );
}

function requestNode(
  card: InspectionCard,
  request: InspectionRequest,
  selected: boolean,
  select: (id: string) => void,
): HTMLElement {
  const observed = backendObserved(card, request);
  const view = requestStatusView({
    statusCode: request.statusCode,
    outcome: request.outcome,
    backendObserved: observed,
  });
  const row = document.createElement('div');
  row.className = `request status-${view.kind}${selected ? ' is-selected' : ''}`;
  row.dataset.requestId = request.id;
  row.dataset.status = view.kind;
  row.setAttribute('role', 'button');
  row.tabIndex = 0;

  const head = document.createElement('div');
  head.className = 'head';
  const method = document.createElement('span');
  method.className = `method ${request.method.toLowerCase()}`;
  method.textContent = request.method;
  const pathNode = document.createElement('span');
  pathNode.className = 'path';
  pathNode.textContent = request.path;
  const time = document.createElement('span');
  time.className = 'time';
  time.textContent = formatClock(request.wallStartedAt, 'seconds');
  const phase = document.createElement('span');
  phase.className = `phase ${request.phase}`;
  phase.textContent = PHASE_LABEL[request.phase];
  const status = document.createElement('span');
  status.className = 'status';
  const duration =
    request.durationMs !== null ? `${String(Math.round(request.durationMs))} ms` : '—';
  status.textContent = `${view.label} · ${duration}`;
  status.title = `${view.phase} · ${view.detail}`;
  head.append(method, pathNode, time, phase, status);

  const backendLine = document.createElement('div');
  backendLine.className = 'backend-line';
  if (request.backend === null) {
    backendLine.textContent = 'sin ruta';
  } else {
    backendLine.append(
      document.createTextNode(`${request.backend.handlerName ?? 'sin resolver'} · `),
      codeLink(
        `${request.backend.file}:${String(request.backend.line)}`,
        request.backend.file,
        request.backend.line,
        stepEndLine(card, request.backend.file, request.backend.line, null),
      ),
    );
  }

  row.append(head, backendLine);
  row.addEventListener('click', () => {
    select(request.id);
  });
  row.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    select(request.id);
  });
  return row;
}

function renderRuntime(runtime: InspectionRuntime): void {
  const status = element('runtime-status');
  status.classList.remove('is-on', 'is-connecting', 'is-warn');
  switch (runtime.status) {
    case 'connected':
      status.textContent = 'Node conectado';
      status.classList.add('is-on');
      break;
    case 'connecting':
      status.textContent = 'Conectando con Node…';
      status.classList.add('is-connecting');
      break;
    case 'unavailable':
      status.textContent = 'Inspector de Node no disponible';
      status.classList.add('is-warn');
      break;
    default:
      status.textContent = 'Node desconectado';
      break;
  }

  const port =
    runtime.status === 'connected' && runtime.port !== null
      ? ` · 127.0.0.1:${String(runtime.port)}`
      : '';
  element('runtime-message').textContent = `${runtime.message ?? ''}${port}`;
}

function isMode(value: string | undefined): value is InspectionMode {
  return value !== undefined && (INSPECTION_MODES as readonly string[]).includes(value);
}

function renderModes(mode: InspectionMode): void {
  document.querySelectorAll<HTMLButtonElement>('.mode[data-mode]').forEach((button) => {
    const active = button.dataset.mode === mode;
    button.classList.toggle('is-on', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  element('idle-hint').textContent = `${MODE_HINT[mode]} Haz clic para ver el detalle.`;
}

function tokenFragment(tokens: readonly HighlightToken[]): DocumentFragment {
  const fragment = document.createDocumentFragment();
  for (const item of tokens) {
    if (item.text === '') continue;
    if (item.kind === null) {
      fragment.append(document.createTextNode(item.text));
    } else {
      const span = document.createElement('span');
      span.className = `tok-${item.kind}`;
      span.textContent = item.text;
      fragment.append(span);
    }
  }
  return fragment;
}

function renderHighlightedText(
  container: HTMLElement,
  text: string,
  language: HighlightLanguage,
  maxLines: number,
): boolean {
  container.replaceChildren();
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const state = createHighlightState();
  const count = Math.min(lines.length, maxLines);
  for (let index = 0; index < count; index += 1) {
    if (index > 0) container.append(document.createTextNode('\n'));
    container.append(tokenFragment(highlightLine(lines[index] ?? '', language, state)));
  }
  return lines.length > count;
}

type PanelCodeEditor = CodeEditorView;

const CODE_LINE_HEIGHT = 17;
const codeBuffers = new Map<string, CodeBuffer>();
const codeEditors = new Map<string, PanelCodeEditor>();
const codeOpen = new Set<string>();
const codeReveal = new Map<string, number>();
let panelDirtySignature = '';
let panelCloseAction: 'save' | 'discard' | null = null;
let panelCloseSource: 'guard' | 'main' | null = null;
let panelCloseReturnFocus: HTMLElement | null = null;

function syncPanelDirtyPaths(): void {
  const paths = dirtyCodePaths(codeBuffers.values());
  const signature = JSON.stringify(paths);
  if (signature === panelDirtySignature) return;
  panelDirtySignature = signature;
  ipcRenderer.send(BROWSER_PANEL_CHANNELS.codeDirty, paths);
}

function showPanelCloseGuard(paths: readonly string[], error: string | null = null): void {
  const guard = element('panel-close-guard');
  if (guard.hidden) {
    panelCloseReturnFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  const list = element('panel-close-paths');
  list.replaceChildren();
  for (const path of paths) {
    const item = document.createElement('li');
    item.textContent = path;
    list.append(item);
  }
  const errorNode = element('panel-close-error');
  errorNode.hidden = error === null;
  errorNode.textContent = error ?? '';
  element('panel-content').inert = true;
  guard.hidden = false;
  element<HTMLButtonElement>('panel-close-save').focus();
}

function hidePanelCloseGuard(): void {
  element('panel-close-guard').hidden = true;
  element('panel-content').inert = false;
  const previous = panelCloseReturnFocus;
  panelCloseReturnFocus = null;
  if (previous?.isConnected === true) previous.focus();
}

function discardAllPanelCode(): void {
  for (const buffer of codeBuffers.values()) {
    if (!buffer.dirty) continue;
    discardCodeBuffer(buffer);
    for (const view of codeEditors.values()) {
      if (view.wrap.dataset.codePath === buffer.path) view.editor.value = buffer.text;
    }
    syncCodePath(buffer.path);
  }
  syncPanelDirtyPaths();
}

function setPanelCloseActionsDisabled(disabled: boolean): void {
  for (const id of ['panel-close-save', 'panel-close-discard', 'panel-close-cancel']) {
    element<HTMLButtonElement>(id).disabled = disabled;
  }
}

async function runPanelCloseAction(
  action: 'save' | 'discard',
  source: 'guard' | 'main',
): Promise<void> {
  if (panelCloseAction !== null) return;
  panelCloseAction = action;
  panelCloseSource = source;
  setPanelCloseActionsDisabled(true);
  let completed = false;
  try {
    const ok = action === 'save' ? await saveAllPanelCode() : true;
    if (action === 'discard') discardAllPanelCode();
    if (!ok) {
      showPanelCloseGuard(
        dirtyCodePaths(codeBuffers.values()),
        'No se pudieron guardar todos los archivos. Recarga los conflictos o inténtalo de nuevo.',
      );
      if (source === 'main') ipcRenderer.send(BROWSER_PANEL_CHANNELS.codeResult, false);
      return;
    }
    hidePanelCloseGuard();
    if (source === 'main') ipcRenderer.send(BROWSER_PANEL_CHANNELS.codeResult, true);
    else completed = true;
  } finally {
    panelCloseAction = null;
    panelCloseSource = null;
    setPanelCloseActionsDisabled(false);
  }
  if (completed) {
    ipcRenderer.send(BROWSER_PANEL_CHANNELS.mapCloseDecision, { decision: action });
  }
}

function syncCodeEditor(view: PanelCodeEditor, path: string): void {
  const buffer = codeBuffers.get(path);
  syncCodeEditorView(
    view,
    {
      loading: buffer === undefined || buffer.loading,
      dirty: buffer?.dirty ?? false,
      conflict: buffer?.conflict ?? false,
      error: buffer?.error ?? null,
    },
    buffer?.text ?? '',
    true,
  );
}

function syncCodePath(path: string): void {
  for (const view of codeEditors.values()) {
    if (view.wrap.dataset.codePath === path) syncCodeEditor(view, path);
  }
}

async function loadPanelCode(path: string, revealLine: number): Promise<void> {
  const existing = codeBuffers.get(path);
  if (!codeNeedsLoad(existing)) return;
  const buffer = createCodeBuffer(path);
  codeBuffers.set(path, buffer);
  codeReveal.set(path, revealLine);
  syncCodePath(path);
  const result = (await ipcRenderer.invoke(IPC_CHANNELS.readFile, {
    path,
  })) as IpcResult<FileContent>;
  if (codeBuffers.get(path) !== buffer) return;
  if (!result.ok) {
    failCodeBufferLoad(buffer, result.error.message);
    syncCodePath(path);
    return;
  }
  loadCodeBufferValue(buffer, result.value.content, result.value.mtimeMs);
  syncCodePath(path);
  syncPanelDirtyPaths();
  const reveal = codeReveal.get(path);
  if (reveal === undefined) return;
  codeReveal.delete(path);
  for (const view of codeEditors.values()) {
    if (view.wrap.dataset.codePath !== path) continue;
    view.editor.scrollTop = Math.max(0, (reveal - 3) * CODE_LINE_HEIGHT);
  }
}

async function savePanelCode(path: string, force = false): Promise<boolean> {
  const buffer = codeBuffers.get(path);
  if (buffer === undefined || buffer.loading) return false;
  if (buffer.conflict && !force) return false;
  const content = buffer.text;
  const result = (await ipcRenderer.invoke(IPC_CHANNELS.saveFile, {
    path,
    content,
    baseMtimeMs: buffer.baseMtimeMs,
  })) as IpcResult<FileSaveResult>;
  if (codeBuffers.get(path) !== buffer) return false;
  if (!result.ok) {
    failCodeBufferSave(
      buffer,
      result.error.message,
      result.error.code === ERROR_CODES.FILE_CONFLICT,
    );
    syncCodePath(path);
    return false;
  }
  saveCodeBufferValue(buffer, content, result.value.mtimeMs);
  syncCodePath(path);
  syncPanelDirtyPaths();
  return true;
}

async function overwritePanelCode(path: string): Promise<void> {
  const read = (await ipcRenderer.invoke(IPC_CHANNELS.readFile, {
    path,
  })) as IpcResult<FileContent>;
  const buffer = codeBuffers.get(path);
  if (buffer === undefined) return;
  if (!read.ok) {
    buffer.error = read.error.message;
    syncCodePath(path);
    return;
  }
  buffer.baseMtimeMs = read.value.mtimeMs;
  await savePanelCode(path, true);
}

async function reloadPanelCode(path: string): Promise<void> {
  if (codeBuffers.get(path)?.dirty === true) return;
  codeBuffers.delete(path);
  syncPanelDirtyPaths();
  await loadPanelCode(path, 0);
}

async function saveAllPanelCode(): Promise<boolean> {
  for (const buffer of [...codeBuffers.values()]) {
    if (!buffer.dirty) continue;
    const saved = await savePanelCode(buffer.path);
    if (!saved) return false;
  }
  return [...codeBuffers.values()].every((buffer) => !buffer.dirty);
}

function savePanelCodeFromKeyboard(): void {
  const active = document.activeElement;
  if (active instanceof HTMLTextAreaElement && active.classList.contains('panel-editor')) {
    if (active.readOnly) return;
    const path = active.dataset.codePath;
    if (path !== undefined) {
      void savePanelCode(path);
      return;
    }
  }
  void saveAllPanelCode();
}

function buildCodeEditor(container: HTMLElement, path: string): PanelCodeEditor {
  const view = createCodeEditor({
    path,
    value: codeBuffers.get(path)?.text ?? '',
    pathOnWrap: true,
    classes: {
      wrap: 'panel-edit',
      editor: 'panel-editor',
      button: 'panel-save',
      dirty: 'panel-dirty',
      status: 'panel-edit-status',
      bar: 'panel-savebar',
    },
    onInput: (value) => {
      const buffer = codeBuffers.get(path);
      if (buffer === undefined) return;
      editCodeBuffer(buffer, value);
      syncCodePath(path);
      syncPanelDirtyPaths();
    },
    onSave: () => {
      void savePanelCode(path);
    },
    onReload: () => {
      void reloadPanelCode(path);
    },
    onOverwrite: () => {
      void overwritePanelCode(path);
    },
  });
  container.replaceChildren(view.wrap);
  return view;
}

function isRemoteCodeFile(file: string): boolean {
  return /^[a-z][a-z\d+.-]*:\/\//i.test(file) && !file.toLowerCase().startsWith('file://');
}

// El código se muestra plegado y se edita sobre el archivo completo: el bloque del snapshot
// está recortado y no sirve para guardar sin perder contenido.
function renderCode(
  container: HTMLElement,
  block: InspectionCodeBlock | null,
  note: string | null,
  highlightLineNumber: number | null,
): void {
  const key = container.id;
  const toggle = document.getElementById(`${key}-toggle`);
  if (block === null || block.lines.length === 0) {
    codeEditors.delete(key);
    if (toggle !== null) toggle.hidden = true;
    container.hidden = false;
    container.replaceChildren();
    const empty = document.createElement('div');
    empty.className = 'code-note';
    empty.textContent = note ?? block?.note ?? 'Código no disponible.';
    container.append(empty);
    return;
  }

  const open = codeOpen.has(key);
  if (toggle instanceof HTMLButtonElement) {
    toggle.hidden = false;
    toggle.textContent = open ? '▾ Código' : '▸ Código';
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.onclick = () => {
      if (codeOpen.has(key)) {
        codeOpen.delete(key);
      } else {
        codeOpen.add(key);
      }
      renderCode(container, block, note, highlightLineNumber);
    };
  }
  container.hidden = !open;
  if (!open) return;

  if (isRemoteCodeFile(block.file)) {
    codeEditors.delete(key);
    const value = block.lines.map((line) => line.text).join('\n');
    const existing = container.querySelector<HTMLTextAreaElement>(
      'textarea.panel-editor[readonly]',
    );
    const editor =
      existing?.parentElement === container ? existing : document.createElement('textarea');
    if (editor.parentElement !== container) {
      editor.className = 'panel-editor';
      editor.readOnly = true;
      editor.spellcheck = false;
      editor.wrap = 'off';
      const capturedNote = document.createElement('div');
      capturedNote.className = 'code-note';
      capturedNote.textContent =
        'Código capturado de la página. No se edita porque el archivo no pertenece al workspace abierto.';
      container.replaceChildren(editor, capturedNote);
    }
    const active = document.activeElement === editor;
    const selectionStart = editor.selectionStart;
    const selectionEnd = editor.selectionEnd;
    const scrollTop = editor.scrollTop;
    editor.setAttribute('aria-label', `Código capturado de ${block.file}`);
    if (editor.value !== value) {
      editor.value = value;
      editor.setSelectionRange(
        Math.min(selectionStart, value.length),
        Math.min(selectionEnd, value.length),
      );
      if (active) editor.focus({ preventScroll: true });
      editor.scrollTop = scrollTop;
    }
    return;
  }

  const existing = codeEditors.get(key);
  const view =
    existing !== undefined &&
    existing.wrap.dataset.codePath === block.file &&
    existing.wrap.parentElement === container
      ? existing
      : buildCodeEditor(container, block.file);
  codeEditors.set(key, view);
  syncCodeEditor(view, block.file);
  void loadPanelCode(block.file, highlightLineNumber ?? block.startLine);
}

function lineRange(code: InspectionCodeBlock): string {
  return code.startLine === code.endLine
    ? `línea ${String(code.startLine)}`
    : `líneas ${String(code.startLine)}–${String(code.endLine)}`;
}

function kvRow(label: string, value: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'kv';
  const key = document.createElement('span');
  key.className = 'k';
  key.textContent = label;
  const text = document.createElement('span');
  text.className = 'v';
  text.textContent = value;
  row.append(key, text);
  return row;
}

function renderElementInfo(info: InspectionElementInfo | null, fallbackSelector: string): void {
  const rows = element('html-rows');
  rows.replaceChildren();
  const empty = element('html-empty');
  if (info === null) {
    element('html-selector').textContent = fallbackSelector;
    element('html-size').textContent = '';
    empty.hidden = false;
    return;
  }
  empty.hidden = true;
  element('html-selector').textContent = elementSelectorLabel(info);
  element('html-size').textContent =
    `${elementSizeLabel(info)} · x ${String(Math.round(info.rect.x))} · y ${String(
      Math.round(info.rect.y),
    )}`;
  for (const group of elementStyleGroups(info.styles)) {
    rows.append(kvRow(group.label, group.value));
  }
  const grouped = new Set<string>(ELEMENT_STYLE_GROUPS.flatMap((group) => [...group.names]));
  const rest = info.styles.filter((style) => !grouped.has(style.name) && style.value !== '');
  if (rest.length > 0) {
    rows.append(kvRow('Otros', rest.map((style) => `${style.name}: ${style.value}`).join(' · ')));
  }
  const attributes = info.attributes
    .map((attribute) => `${attribute.name}="${attribute.value}"`)
    .join(' ');
  if (attributes !== '') rows.append(kvRow('Atributos', attributes));
  if (info.text !== null) rows.append(kvRow('Texto', info.text));
}

function sqlCellText(value: string | number | boolean | null): string {
  if (value === null) return 'NULL';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

function sqlResultNode(result: InspectionSqlResult): HTMLElement {
  const container = document.createElement('div');
  container.className = 'sql-result';

  const head = document.createElement('div');
  head.className = 'result-head';
  const driver = document.createElement('span');
  driver.textContent = `${result.driver} · ${formatClock(result.observedAt, 'seconds')}`;
  const count = document.createElement('span');
  count.className = 'result-count';
  count.textContent = result.rowCount === 1 ? '1 fila' : `${String(result.rowCount)} filas`;
  head.append(driver, count);
  container.append(head);

  if (result.columns.length === 0 || result.rows.length === 0) {
    const note = document.createElement('div');
    note.className = 'result-note';
    note.textContent =
      result.rows.length === 0 ? 'La consulta no devolvió filas.' : 'Sin columnas en la muestra.';
    container.append(note);
    return container;
  }

  const grid = document.createElement('div');
  grid.className = 'result-grid';
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const column of result.columns) {
    const th = document.createElement('th');
    th.textContent = column;
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = document.createElement('tbody');
  for (const row of result.rows) {
    const tr = document.createElement('tr');
    for (let index = 0; index < result.columns.length; index += 1) {
      const td = document.createElement('td');
      const value = row[index] ?? null;
      td.textContent = sqlCellText(value);
      if (value === null) td.className = 'is-null';
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.append(thead, tbody);
  grid.append(table);
  container.append(grid);

  if (result.truncated || result.rows.length < result.rowCount) {
    const note = document.createElement('div');
    note.className = 'result-note';
    note.textContent = `Muestra de ${String(result.rows.length)} de ${String(
      result.rowCount,
    )} filas · límite de captura en memoria.`;
    container.append(note);
  }
  return container;
}

const SQL_OPERATION_LABEL: Record<InspectionSqlQuery['operation'], string> = {
  select: 'SELECT',
  insert: 'INSERT',
  update: 'UPDATE',
  delete: 'DELETE',
  replace: 'REPLACE',
  other: 'SQL',
};

function queryNode(
  query: InspectionSqlQuery,
  file: string | null,
  endLine: number | null,
): HTMLElement {
  const container = document.createElement('div');
  container.className = query.status === 'observed' ? 'query is-observed' : 'query';

  const head = document.createElement('div');
  head.className = 'head';
  const operation = document.createElement('span');
  operation.className = 'op';
  operation.textContent = SQL_OPERATION_LABEL[query.operation];
  const state = document.createElement('span');
  state.className = 'state';
  state.textContent = query.status === 'observed' ? 'OBSERVADA' : 'POSIBLE';
  head.append(operation, state);
  container.append(head);

  const sql = document.createElement('div');
  sql.className = 'sql';
  renderHighlightedText(sql, query.sql ?? '', 'sql', 80);
  container.append(sql);

  const parts: Node[] = [];
  if (query.tablesRead.length > 0) {
    parts.push(document.createTextNode(`lee ${query.tablesRead.join(', ')}`));
  }
  if (query.tablesWritten.length > 0) {
    parts.push(document.createTextNode(`escribe ${query.tablesWritten.join(', ')}`));
  }
  if (query.columns.length > 0) {
    parts.push(
      document.createTextNode(`columnas ${query.columns.map((column) => column.name).join(', ')}`),
    );
  }
  if (query.dialect !== null) parts.push(document.createTextNode(query.dialect));
  if (query.result === null && query.callMethod !== null) {
    parts.push(document.createTextNode(query.callMethod));
  }
  if (query.observedAt !== null) {
    parts.push(document.createTextNode(formatClock(query.observedAt, 'seconds')));
  }
  if (query.line > 0) {
    const label = `línea ${String(query.line)}`;
    parts.push(
      file === null ? document.createTextNode(label) : codeLink(label, file, query.line, endLine),
    );
  }
  const meta = document.createElement('div');
  meta.className = 'meta';
  parts.forEach((part, index) => {
    if (index > 0) {
      meta.append(document.createTextNode(' · '));
    }
    meta.append(part);
  });
  container.append(meta);

  const flags: string[] = [];
  if (query.dynamic) flags.push('SQL dinámico: el texto puede variar en ejecución');
  if (query.selectStar) flags.push('SELECT *');
  if (query.parse === 'fallback') flags.push('análisis por texto, sin AST');
  if (query.note !== null && query.note !== '') flags.push(query.note);
  if (flags.length > 0) {
    const note = document.createElement('div');
    note.className = 'meta';
    note.textContent = flags.join(' · ');
    container.append(note);
  }

  if (query.result !== null) container.append(sqlResultNode(query.result));
  return container;
}

function queriesEmptyText(card: InspectionCard): string {
  if (card.backend === null) {
    return card.endpoint !== null
      ? 'Sin SQL asociado a este elemento. No se pudo identificar la ruta del backend.'
      : 'Sin SQL asociado a este elemento. No hay ninguna petición enlazada.';
  }
  if (!card.backend.resolved) {
    return 'Sin SQL asociado a este elemento. No se identificó el manejador de la ruta.';
  }
  return 'Sin SQL en el manejador de esta ruta.';
}

function renderQueries(card: InspectionCard): void {
  const container = element('queries');
  container.replaceChildren();
  const visible = card.queries.filter((query) => query.sql !== null);
  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = queriesEmptyText(card);
    container.append(empty);
    return;
  }

  const backend = card.backend;
  for (const query of visible) {
    const endLine =
      backend !== null && query.line >= backend.line && query.line <= backend.endLine
        ? backend.endLine
        : null;
    container.append(queryNode(query, backend?.file ?? null, endLine));
  }
}

function sameBackend(card: InspectionCard, request: InspectionRequest): boolean {
  const cardBackend = card.backend;
  const requestBackend = request.backend;
  if (cardBackend === null || requestBackend === null) return false;
  return cardBackend.file === requestBackend.file && cardBackend.line === requestBackend.line;
}

function requestSteps(card: InspectionCard, request: InspectionRequest): SequenceStep[] {
  const steps: SequenceStep[] = [];
  const start = request.wallStartedAt;
  const end = request.durationMs !== null ? start + request.durationMs : null;
  const backendMatches = sameBackend(card, request);
  const clickSession = start >= card.createdAt - 150;

  if (request.initiatorFunction !== null) {
    steps.push({ at: start, tag: 'FRONTEND', text: request.initiatorFunction, tone: 'normal' });
  }
  steps.push({
    at: start,
    tag: 'HTTP',
    text: `${request.method} ${request.path}`,
    tone: 'normal',
  });

  if (backendMatches && clickSession && card.execution !== null) {
    const at = card.execution.observedAt;
    if (at >= start - 50 && (end === null || at <= end + 500)) {
      const name = card.execution.functionName ?? 'función en ejecución';
      steps.push({
        at,
        tag: 'BACKEND',
        text: `${name} · ${card.execution.file}:${String(card.execution.line)}`,
        tone: 'ok',
        file: card.execution.file,
        line: card.execution.line,
        endLine: stepEndLine(card, card.execution.file, card.execution.line, card.execution.code),
      });
    }
  }

  if (backendMatches && clickSession) {
    for (const query of card.queries) {
      if (query.observedAt === null || query.sql === null) continue;
      if (query.observedAt < start - 50 || (end !== null && query.observedAt > end + 500)) continue;
      const tables = query.tablesWritten.length > 0 ? query.tablesWritten : query.tablesRead;
      const target = tables.length > 0 ? ` ${tables.join(', ')}` : '';
      const backend = card.backend;
      steps.push({
        at: query.observedAt,
        tag: 'SQL',
        text: `${SQL_OPERATION_LABEL[query.operation]}${target}`,
        tone: 'ok',
        file: backend?.file ?? null,
        line: query.line > 0 ? query.line : null,
        endLine:
          backend !== null && query.line >= backend.line && query.line <= backend.endLine
            ? backend.endLine
            : null,
      });
    }
  }

  if (request.outcome === 'pending') {
    steps.push({ at: null, tag: 'RESPUESTA', text: 'Pendiente', tone: 'normal' });
  } else if (end !== null) {
    const view = requestStatusView({
      statusCode: request.statusCode,
      outcome: request.outcome,
      backendObserved: backendObserved(card, request),
    });
    const duration =
      request.durationMs !== null ? ` · ${String(Math.round(request.durationMs))} ms` : '';
    steps.push({
      at: end,
      tag: 'RESPUESTA',
      text: `${view.label}${duration}`,
      tone: view.tone === 'error' ? 'error' : 'ok',
    });
  }

  return sortSequenceSteps(steps);
}

function renderSequence(card: InspectionCard, request: InspectionRequest | null): void {
  const container = element('sequence');
  container.replaceChildren();
  if (request === null) return;
  for (const step of requestSteps(card, request)) {
    const row = document.createElement('div');
    row.className = step.tone === 'normal' ? 'seq-item' : `seq-item is-${step.tone}`;
    const time = document.createElement('span');
    time.className = 'seq-time';
    time.textContent = step.at === null ? '—' : formatClock(step.at, 'seconds');
    const tag = document.createElement('span');
    tag.className = 'seq-tag';
    tag.textContent = step.tag;
    const text = document.createElement('span');
    text.className = 'seq-text';
    if (
      step.file !== null &&
      step.file !== undefined &&
      step.line !== null &&
      step.line !== undefined
    ) {
      text.append(codeLink(step.text, step.file, step.line, step.endLine));
    } else {
      text.textContent = step.text;
    }
    row.append(time, tag, text);
    container.append(row);
  }
}

function executionEmptyText(card: InspectionCard, runtime: InspectionRuntime): string {
  if (runtime.status === 'connecting') {
    return 'Conectando…';
  }
  if (card.backend?.framework === 'fastapi' || card.backend?.framework === 'flask') {
    return 'Adaptador solo para Node.';
  }
  return 'Sin ejecución observada.';
}

function renderExecution(
  card: InspectionCard,
  execution: InspectionExecution | null,
  runtime: InspectionRuntime,
): void {
  const container = element('execution');
  const empty = element('execution-empty');
  if (execution === null) {
    container.hidden = true;
    empty.hidden = false;
    empty.textContent = executionEmptyText(card, runtime);
    return;
  }

  container.hidden = false;
  empty.hidden = true;
  const functionName = execution.functionName ?? 'función en ejecución';
  const location = element('execution-loc');
  location.replaceChildren(
    document.createTextNode(`${functionName} · `),
    codeLink(
      `${execution.file}:${String(execution.line)}:${String(execution.column)}`,
      execution.file,
      execution.line,
      stepEndLine(card, execution.file, execution.line, execution.code),
    ),
  );
  element('breakpoints').textContent = execution.breakpoints
    .map((breakpoint) => `${breakpoint.method} ${breakpoint.path}`)
    .join(', ');

  const codeFile = element('execution-code-file');
  const codeRange = element('execution-code-range');
  if (execution.code !== null) {
    codeFile.replaceChildren(
      codeLink(
        execution.code.file,
        execution.code.file,
        execution.code.startLine,
        execution.code.endLine,
      ),
    );
    codeRange.textContent = lineRange(execution.code);
  } else {
    codeFile.replaceChildren(
      codeLink(
        execution.file,
        execution.file,
        execution.line,
        stepEndLine(card, execution.file, execution.line, null),
      ),
    );
    codeRange.textContent = '';
  }
  renderCode(element('execution-code'), execution.code, execution.codeNote, execution.line);
}

interface DisplayBody {
  text: string;
  truncated: boolean;
}

function prettyBody(body: CapturedBody): DisplayBody {
  try {
    const parsed: unknown = JSON.parse(body.text);
    if (parsed !== null && typeof parsed === 'object') {
      return { text: JSON.stringify(parsed, null, 2), truncated: body.truncated };
    }
  } catch {
    // Cuerpo recortado o no estrictamente JSON: se muestra tal cual.
  }
  return { text: body.text, truncated: body.truncated };
}

function renderBody(
  bodyId: string,
  headId: string,
  body: CapturedBody | null,
  label: string,
): boolean {
  const container = element(bodyId);
  const head = element(headId);
  if (body === null) {
    head.hidden = true;
    container.hidden = true;
    container.replaceChildren();
    return false;
  }
  const display = prettyBody(body);
  head.hidden = false;
  head.textContent = label;
  container.hidden = false;
  const overflow = renderHighlightedText(container, display.text, 'json', MAX_BODY_LINES);
  return display.truncated || overflow;
}

function renderHandler(card: InspectionCard): void {
  const handler = element('handler');
  if (card.handler === null) {
    handler.textContent = card.status === 'resolving' ? 'Resolviendo…' : 'Sin manejador';
  } else {
    const source =
      card.handler.source === 'react'
        ? 'React'
        : card.handler.source === 'vue'
          ? 'Vue'
          : 'listener';
    const tags = handlerProfileTags(card.handler.profile);
    handler.textContent = `${card.handler.event} → ${handlerLabel(
      card.handler.name,
      card.handler.profile,
    )}${tags.length === 0 ? '' : ` · ${tags.join(' · ')}`} · ${source}`;
  }

  const location = element('handler-loc');
  if (card.handler !== null && card.handler.url !== null) {
    const handlerUrl = card.handler.url;
    const handler = card.handler;
    const column = handler.column !== null ? `:${String(handler.column)}` : '';
    const code = handler.code;
    const line = handler.line ?? code?.startLine ?? 0;
    const target = code?.file ?? handlerUrl;
    const start = code?.startLine ?? line;
    const label = line > 0 ? `${handlerUrl}:${String(line)}${column}` : handlerUrl;
    location.replaceChildren(codeLink(label, target, start, code?.endLine ?? null));
  } else {
    location.textContent = card.handler?.note ?? '';
  }

  const wrap = element('handler-code-wrap');
  const code = card.handler?.code ?? null;
  if (code === null) {
    wrap.hidden = true;
    element('handler-code').replaceChildren();
    return;
  }
  wrap.hidden = false;
  element('handler-code-file').replaceChildren(
    codeLink(code.file, code.file, code.startLine, code.endLine),
  );
  element('handler-code-range').textContent = lineRange(code);
  renderCode(element('handler-code'), code, null, null);
}

function renderBackend(card: InspectionCard): void {
  const backend = element('backend');
  const location = element('backend-loc');
  const wrap = element('backend-code-wrap');
  if (card.backend === null) {
    backend.textContent = '—';
    location.textContent = '';
    wrap.hidden = true;
    element('backend-code').replaceChildren();
    return;
  }

  backend.textContent = card.backend.handlerName ?? 'sin resolver';
  const range =
    card.backend.line === card.backend.endLine
      ? String(card.backend.line)
      : `${String(card.backend.line)}–${String(card.backend.endLine)}`;
  location.replaceChildren(
    codeLink(
      `${card.backend.file}:${range}`,
      card.backend.file,
      card.backend.line,
      card.backend.endLine,
    ),
  );

  wrap.hidden = false;
  const codeFile = element('backend-code-file');
  if (card.backend.code !== null) {
    codeFile.replaceChildren(
      codeLink(
        card.backend.code.file,
        card.backend.code.file,
        card.backend.code.startLine,
        card.backend.code.endLine,
      ),
    );
    element('backend-code-range').textContent = lineRange(card.backend.code);
  } else {
    codeFile.replaceChildren(
      codeLink(card.backend.file, card.backend.file, card.backend.line, card.backend.endLine),
    );
    element('backend-code-range').textContent = '';
  }
  const highlight =
    card.execution !== null &&
    card.backend.code !== null &&
    card.execution.file === card.backend.code.file
      ? card.execution.line
      : null;
  renderCode(element('backend-code'), card.backend.code, card.backend.codeNote, highlight);
}

function codeNodeTypeLabel(node: InspectionCodeTreeNode): string {
  switch (node.nodeType) {
    case 1:
      return 'elemento';
    case 3:
      return 'texto';
    case 8:
      return 'comentario';
    case 9:
      return 'documento';
    case 10:
      return 'doctype';
    case 11:
      return 'fragmento';
    default:
      return `nodo ${String(node.nodeType)}`;
  }
}

function codeNodeText(node: InspectionCodeTreeNode): string {
  if (node.nodeType === 3) return `"${node.value ?? ''}"`;
  if (node.nodeType === 8) return `<!-- ${node.value ?? ''} -->`;
  if (node.nodeType === 10)
    return `<!DOCTYPE ${node.name}${node.value === null ? '' : ` ${node.value}`}>`;
  if (node.nodeType === 9) return '#document';
  if (node.nodeType === 11) return '#document-fragment';
  return `<${node.name}>`;
}

function appendCodeTreeLabel(target: HTMLElement, node: InspectionCodeTreeNode): void {
  const tag = document.createElement('span');
  tag.className = 'code-tree-tag';
  tag.textContent = codeNodeText(node);
  target.append(tag);
  if (node.nodeType !== 1) return;
  for (const attribute of node.attributes) {
    target.append(document.createTextNode(' '));
    const name = document.createElement('span');
    name.className = 'code-tree-attr';
    name.textContent = attribute.name;
    target.append(name, document.createTextNode(`="${attribute.value}"`));
  }
  if (node.value !== null && node.value !== '') {
    const text = document.createElement('span');
    text.className = 'code-tree-text';
    text.textContent = ` ${node.value.slice(0, 120)}`;
    target.append(text);
  }
}

async function codeInvoke<T>(channel: string, payload: unknown): Promise<T> {
  const result = (await ipcRenderer.invoke(channel, payload)) as IpcResult<T>;
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

function setCodeError(message: string | null): void {
  const error = element('code-error');
  error.hidden = message === null;
  error.textContent = message ?? '';
}

function registerCodeNodes(nodes: InspectionCodeTreeNode[], parentId: number | null = null): void {
  for (const node of nodes) {
    codeNodes.set(node.id, parentId === null ? node : { ...node, parentId });
    registerCodeNodes(node.children, node.id);
  }
}

function codeSearchText(node: InspectionCodeTreeNode): string {
  return [
    node.name,
    node.value ?? '',
    ...node.attributes.flatMap((attribute) => [attribute.name, attribute.value]),
  ]
    .join(' ')
    .toLowerCase();
}

function renderCodeTree(): void {
  const tree = element('code-tree');
  const empty = element('code-empty');
  tree.replaceChildren();
  const root = codeRootId === null ? undefined : codeNodes.get(codeRootId);
  const query = element<HTMLInputElement>('code-search').value.trim().toLowerCase();
  empty.hidden = root !== undefined;
  if (root === undefined) return;
  const walk = (node: InspectionCodeTreeNode, depth: number): void => {
    const row = document.createElement('div');
    row.className = 'code-tree-row';
    row.style.paddingLeft = `${String(depth * 12)}px`;
    if (node.id === codeSelectedId) row.classList.add('is-selected');
    if (query !== '' && codeSearchText(node).includes(query)) row.classList.add('is-match');
    const expander = document.createElement('button');
    expander.type = 'button';
    expander.className = 'code-tree-expander';
    expander.textContent = node.childNodeCount === 0 ? '' : codeExpanded.has(node.id) ? '▾' : '▸';
    expander.tabIndex = node.childNodeCount === 0 ? -1 : 0;
    expander.setAttribute(
      'aria-label',
      codeExpanded.has(node.id) ? 'Contraer nodo' : 'Expandir nodo',
    );
    expander.addEventListener('click', () => {
      if (codeExpanded.has(node.id)) codeExpanded.delete(node.id);
      else codeExpanded.add(node.id);
      renderCodeTree();
      if (codeExpanded.has(node.id) && node.children.length === 0 && node.childNodeCount > 0) {
        void loadCodeChildren(node.id);
      }
    });
    const label = document.createElement('button');
    label.type = 'button';
    label.className = 'code-tree-label';
    label.dataset.codeNodeId = String(node.id);
    appendCodeTreeLabel(label, node);
    label.addEventListener('click', () => void selectCodeNode(node.id));
    label.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') {
        event.preventDefault();
        codeExpanded.add(node.id);
        renderCodeTree();
        if (node.children.length === 0 && node.childNodeCount > 0) void loadCodeChildren(node.id);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        codeExpanded.delete(node.id);
        renderCodeTree();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const labels = Array.from(tree.querySelectorAll<HTMLButtonElement>('.code-tree-label'));
        const index = labels.indexOf(label);
        const next = labels[index + (event.key === 'ArrowDown' ? 1 : -1)];
        next?.focus();
      }
    });
    row.append(expander, label);
    tree.append(row);
    if (!codeExpanded.has(node.id)) return;
    const children = document.createElement('div');
    children.className = 'code-tree-children';
    for (const child of node.children) walk(child, depth + 1);
    if (node.childNodeCount > node.children.length) {
      const loading = document.createElement('div');
      loading.className = 'code-tree-text';
      loading.style.paddingLeft = `${String((depth + 1) * 12)}px`;
      loading.textContent = 'Cargando hijos…';
      children.append(loading);
    }
    tree.append(children);
  };
  walk(root, 0);
}

async function loadCodeChildren(nodeId: number): Promise<void> {
  try {
    const result = await codeInvoke<InspectionCodeTreeResult>(BROWSER_PANEL_CHANNELS.codeTree, {
      nodeId,
    });
    registerCodeNodes(result.nodes, nodeId);
    const node = codeNodes.get(nodeId);
    if (node !== undefined) node.children = result.nodes;
    renderCodeTree();
  } catch (error) {
    setCodeError(error instanceof Error ? error.message : String(error));
  }
}

async function reloadCodeTree(preserveSelection = true): Promise<void> {
  const sequence = ++codeLoadSequence;
  try {
    const result = await codeInvoke<InspectionCodeTreeResult>(BROWSER_PANEL_CHANNELS.codeTree, {});
    if (sequence !== codeLoadSequence || !codeMode) return;
    codeRootId = result.rootId;
    codeNodes.clear();
    registerCodeNodes(result.nodes);
    if (result.rootId !== null) codeExpanded.add(result.rootId);
    if (!preserveSelection || (codeSelectedId !== null && !codeNodes.has(codeSelectedId))) {
      codeSelectedId = preserveSelection ? result.rootId : null;
    }
    renderCodeTree();
    element('code-status').textContent = `${String(codeNodes.size)} nodos cargados`;
    if (codeSelectedId !== null) await selectCodeNode(codeSelectedId, false);
  } catch (error) {
    setCodeError(error instanceof Error ? error.message : String(error));
    element('code-status').textContent = 'DOM no disponible';
  }
}

function codeActionAvailability(node: InspectionCodeTreeNode | null): void {
  document
    .querySelectorAll<HTMLButtonElement>('#code-actions button[data-code-action]')
    .forEach((button) => {
      const action = button.dataset.codeAction;
      button.disabled =
        node === null ||
        (action === 'edit-text' && node.nodeType !== 3) ||
        ((action === 'edit-attribute' || action === 'edit-html') && node.nodeType !== 1);
    });
}

async function selectCodeNode(nodeId: number, selectEvidence = true): Promise<void> {
  codeSelectedId = nodeId;
  const node = codeNodes.get(nodeId) ?? null;
  codeCurrentNode = node;
  element('code-node-summary').textContent =
    node === null
      ? 'El nodo seleccionado ya no existe.'
      : `${codeNodeTypeLabel(node)} · id ${String(node.id)} · ${codeNodeText(node)}`;
  codeActionAvailability(node);
  renderCodeTree();
  if (selectEvidence) {
    codeEvidenceCardId = null;
    if (node?.nodeType !== 1) renderCodeEvidence(null);
  }
  if (node === null) return;
  try {
    if (selectEvidence && node.nodeType === 1) {
      codeEvidenceCardId = null;
      const card = await codeInvoke<InspectionCard>(BROWSER_PANEL_CHANNELS.codeSelect, { nodeId });
      codeEvidenceCardId = card.id;
      renderCodeEvidence(card);
    }
    codeCurrentDetail = null;
    const detail = await codeInvoke<InspectionCodeDetail>(BROWSER_PANEL_CHANNELS.codeDetail, {
      nodeId,
    });
    codeCurrentDetail = detail;
    renderCodeDetail();
    await runCodeCommand({ action: 'highlight', nodeId }, false);
  } catch (error) {
    setCodeError(error instanceof Error ? error.message : String(error));
  }
}

function showCodeTab(tab: string): void {
  document.querySelectorAll<HTMLButtonElement>('[data-code-tab]').forEach((button) => {
    const active = button.dataset.codeTab === tab;
    button.classList.toggle('is-on', active);
    button.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll<HTMLElement>('[data-code-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.codePanel !== tab;
  });
}

function renderCodeBox(detail: InspectionCodeDetail): void {
  const box = element('code-box');
  box.replaceChildren();
  const model = detail.boxModel;
  if (model === null) {
    const empty = document.createElement('div');
    empty.className = 'note';
    empty.textContent = 'Sin modelo de caja para este nodo.';
    box.append(empty);
    return;
  }
  for (const label of ['content', 'padding', 'border', 'margin'] as const) {
    const quad = model[label][0];
    const cell = document.createElement('div');
    cell.className = 'code-box-cell';
    const title = document.createElement('strong');
    title.textContent = label;
    cell.append(
      title,
      document.createTextNode(
        quad === undefined
          ? '—'
          : `${String(Math.round(quad.x))}, ${String(Math.round(quad.y))} · ${String(Math.round(quad.width))} × ${String(Math.round(quad.height))}`,
      ),
    );
    box.append(cell);
  }
}

function openCodeEditor(action: string, label: string, value: string, name?: string): void {
  element('code-editor').hidden = false;
  element('code-editor').dataset.action = action;
  element('code-editor').dataset.name = name ?? '';
  element('code-editor-label').textContent = label;
  element<HTMLTextAreaElement>('code-editor-input').value = value;
  element<HTMLTextAreaElement>('code-editor-input').focus();
}

async function runCodeCommand(command: InspectionCodeCommand, refresh = true): Promise<void> {
  try {
    setCodeError(null);
    await codeInvoke<void>(BROWSER_PANEL_CHANNELS.codeCommand, command);
    if (!refresh || codeSelectedId === null) return;
    if (command.action === 'remove') {
      codeSelectedId = codeCurrentNode?.parentId ?? codeRootId;
    }
    await reloadCodeTree();
  } catch (error) {
    setCodeError(error instanceof Error ? error.message : String(error));
  }
}

function renderCodeDetail(): void {
  const detail = codeCurrentDetail;
  const node = codeCurrentNode;
  renderCodeBox(
    detail ?? {
      outerHTML: null,
      jsPath: null,
      boxModel: null,
      matchedRules: [],
      computedStyles: [],
      listeners: [],
      accessibility: [],
    },
  );
  const rules = element('code-rules');
  rules.replaceChildren();
  if (detail !== null) {
    for (const rule of detail.matchedRules) {
      const card = document.createElement('div');
      card.className = 'code-rule';
      const head = document.createElement('div');
      head.className = 'code-rule-head';
      head.textContent = rule.selector;
      const origin = document.createElement('span');
      origin.className = 'code-rule-origin';
      origin.textContent = `${rule.origin}${rule.url === null ? '' : ` · ${rule.url}`}`;
      head.append(origin);
      card.append(head);
      for (const property of rule.properties) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'code-property';
        if (property.disabled) row.classList.add('is-disabled');
        const name = document.createElement('span');
        name.className = 'code-property-name';
        name.textContent = `${property.name}:`;
        const value = document.createElement('span');
        value.className = 'code-property-value';
        value.textContent = `${property.value}${property.important ? ' !important' : ''}`;
        row.append(name, value);
        row.addEventListener('click', () => {
          if (node === null || property.styleSheetId === null || property.range === null) {
            setCodeError('Esta propiedad no permite edición directa.');
            return;
          }
          openCodeEditor('style', `Editar ${property.name}`, property.value, property.name);
          element('code-editor').dataset.styleSheetId = property.styleSheetId;
          element('code-editor').dataset.range = JSON.stringify(property.range);
        });
        card.append(row);
      }
      rules.append(card);
    }
  }
  if (rules.childElementCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Sin reglas CSS que coincidan.';
    rules.append(empty);
  }
  renderCodeComputed();
  renderCodeListeners();
  renderCodeAccessibility();
  element('code-outer-html').textContent = detail?.outerHTML ?? 'Sin HTML externo.';
  element('code-js-path').textContent = detail?.jsPath ?? 'Sin ruta JavaScript para este nodo.';
}

function renderCodeComputed(): void {
  const target = element('code-computed');
  target.replaceChildren();
  const query = element<HTMLInputElement>('code-computed-search').value.trim().toLowerCase();
  const styles = (codeCurrentDetail?.computedStyles ?? []).filter(
    (style) =>
      style.name.toLowerCase().includes(query) || style.value.toLowerCase().includes(query),
  );
  for (const style of styles) {
    const row = document.createElement('div');
    row.className = 'code-list-row';
    const name = document.createElement('span');
    name.textContent = style.name;
    const value = document.createElement('span');
    value.textContent = style.value;
    row.append(name, value);
    target.append(row);
  }
  if (styles.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Sin estilos computados que coincidan.';
    target.append(empty);
  }
}

function renderCodeListeners(): void {
  const target = element('code-listeners');
  target.replaceChildren();
  const listeners = codeCurrentDetail?.listeners ?? [];
  for (const listener of listeners) {
    const row = document.createElement('div');
    row.className = 'code-list-row';
    const type = document.createElement('span');
    type.textContent = listener.type;
    const detail = document.createElement('span');
    const flags = [
      listener.useCapture ? 'captura' : null,
      listener.passive ? 'pasivo' : null,
      listener.once ? 'una vez' : null,
    ].filter((flag): flag is string => flag !== null);
    const location =
      listener.lineNumber === null
        ? ''
        : ` · ${listener.scriptId ?? ''}:${String(listener.lineNumber)}:${String(listener.columnNumber ?? 0)}`;
    detail.textContent = `${flags.join(' · ')}${location}${listener.handler === null ? '' : ` · ${listener.handler}`}`;
    row.append(type, detail);
    target.append(row);
  }
  if (listeners.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'No se encontraron manejadores de eventos en este nodo.';
    target.append(empty);
  }
}

function renderCodeAccessibility(): void {
  const target = element('code-accessibility');
  target.replaceChildren();
  const nodes = codeCurrentDetail?.accessibility ?? [];
  for (const node of nodes) {
    const row = document.createElement('div');
    row.className = 'code-list-row';
    const role = document.createElement('span');
    role.textContent = node.role ?? 'sin rol';
    const detail = document.createElement('span');
    detail.textContent = [node.name, node.value, node.description]
      .filter((value): value is string => value !== null)
      .join(' · ');
    row.append(role, detail);
    target.append(row);
  }
  if (nodes.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Sin nodos de accesibilidad para este elemento.';
    target.append(empty);
  }
}

function codeSection(title: string): HTMLElement {
  const section = document.createElement('section');
  const heading = document.createElement('h3');
  heading.textContent = title;
  section.append(heading);
  return section;
}

function renderCodeEvidence(card: InspectionCard | null): void {
  const target = element('code-evidence-content');
  if (document.activeElement instanceof HTMLElement && target.contains(document.activeElement))
    return;
  target.replaceChildren();
  if (card === null) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Selecciona un elemento para resolver frontend, backend, JSON y SQL.';
    target.append(empty);
    return;
  }
  const title = document.createElement('div');
  title.className = 'value';
  title.textContent = `<${card.element.tag}> ${card.element.text ?? ''}`.trim();
  target.append(title);
  if (card.evidence.length > 0) {
    const chips = document.createElement('div');
    chips.className = 'chips';
    for (const evidence of card.evidence) {
      const chip = document.createElement('span');
      chip.className = `chip ${evidence.toLowerCase()}`;
      chip.textContent = evidence;
      chips.append(chip);
    }
    target.append(chips);
  }
  if (card.elementInfo !== null) {
    const html = codeSection('HTML/CSS');
    html.append(kvRow('Selector', elementSelectorLabel(card.elementInfo)));
    html.append(kvRow('Tamaño', elementSizeLabel(card.elementInfo)));
    for (const group of elementStyleGroups(card.elementInfo.styles)) {
      html.append(kvRow(group.label, group.value));
    }
    target.append(html);
  }
  if (card.handler !== null) {
    const frontend = codeSection('Frontend');
    frontend.append(kvRow('Manejador', handlerLabel(card.handler.name, card.handler.profile)));
    if (card.handler.code !== null) {
      frontend.append(
        codeLink(
          `${card.handler.code.file}:${lineRange(card.handler.code)}`,
          card.handler.code.file,
          card.handler.code.startLine,
          card.handler.code.endLine,
        ),
      );
      const code = document.createElement('div');
      code.id = 'code-handler-evidence';
      code.className = 'code-evidence-code';
      codeOpen.add(code.id);
      renderCode(code, card.handler.code, null, card.handler.line);
      frontend.append(code);
    }
    target.append(frontend);
  }
  if (card.backend !== null) {
    const backend = codeSection('Backend');
    backend.append(kvRow('Ruta', `${card.backend.method} ${card.backend.routePath}`));
    backend.append(
      codeLink(
        `${card.backend.file}:${String(card.backend.line)}`,
        card.backend.file,
        card.backend.line,
        card.backend.endLine,
      ),
    );
    if (card.backend.code !== null) {
      const code = document.createElement('div');
      code.id = 'code-backend-evidence';
      code.className = 'code-evidence-code';
      codeOpen.add(code.id);
      renderCode(code, card.backend.code, card.backend.codeNote, card.backend.line);
      backend.append(code);
    }
    target.append(backend);
  }
  if (card.requests.length > 0) {
    const json = codeSection('JSON · peticiones de fondo');
    for (const request of card.requests) {
      json.append(
        requestNode(card, request, request.id === card.selectedRequestId, (id) => {
          ipcRenderer.send(BROWSER_PANEL_CHANNELS.selectRequest, id);
        }),
      );
    }
    target.append(json);
  }
  if (card.queries.length > 0) {
    const sql = codeSection('SQL');
    for (const query of card.queries) {
      sql.append(queryNode(query, card.backend?.file ?? null, card.backend?.endLine ?? null));
    }
    target.append(sql);
  }
  if (card.execution !== null) {
    const execution = codeSection('Ejecución observada');
    execution.append(
      codeLink(
        `${card.execution.file}:${String(card.execution.line)}`,
        card.execution.file,
        card.execution.line,
        card.execution.line,
      ),
    );
    target.append(execution);
  }
  if (card.note !== null) {
    const note = document.createElement('div');
    note.className = 'note';
    note.textContent = card.note;
    target.append(note);
  }
}

function render(
  card: InspectionCard | null,
  runtime: InspectionRuntime,
  mode: InspectionMode,
): void {
  document.title = 'Inspección';
  currentCard = card;
  currentRuntime = runtime;
  currentMode = mode;
  applyModeSections(mode);
  const content = element('content');
  const idle = element('idle');
  if (card === null) {
    content.hidden = true;
    idle.hidden = false;
    return;
  }

  idle.hidden = true;
  content.hidden = false;

  element('element').textContent =
    `<${card.element.tag}>${card.element.text !== null ? ` ${card.element.text}` : ''}`;
  const details: string[] = [];
  if (card.element.role !== null) {
    details.push(`rol ${card.element.role}`);
  }
  if (card.element.ariaLabel !== null) {
    details.push(`etiqueta ${card.element.ariaLabel}`);
  }
  if (card.element.inputType !== null) {
    details.push(`tipo ${card.element.inputType}`);
  }
  element('element-detail').textContent = details.join(' · ');

  renderElementInfo(card.elementInfo, card.element.selector ?? `<${card.element.tag}>`);

  renderHandler(card);

  const requests = element('requests');
  requests.replaceChildren();
  const visibleRequests = card.requests.filter((request) => matchesRequestFilter(card, request));
  if (card.requests.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = card.status === 'done' ? 'Sin peticiones' : 'Escuchando…';
    requests.append(empty);
  } else if (visibleRequests.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = 'Ninguna petición coincide con el filtro de estado.';
    requests.append(empty);
  } else {
    for (const request of visibleRequests) {
      requests.append(
        requestNode(card, request, request.id === card.selectedRequestId, (id) => {
          ipcRenderer.send(BROWSER_PANEL_CHANNELS.selectRequest, id);
        }),
      );
    }
  }

  element('endpoint').textContent =
    card.endpoint !== null ? `${card.endpoint.method} ${card.endpoint.path}` : '—';

  const selected = card.requests.find((request) => request.id === card.selectedRequestId) ?? null;
  renderSequence(card, selected);
  const requestTruncated = renderBody(
    'request-body',
    'request-body-head',
    selected?.requestBody ?? null,
    'Enviado',
  );
  const responseTruncated = renderBody(
    'response-body',
    'response-body-head',
    selected?.responseBody ?? null,
    'Respuesta',
  );
  const bodiesNote = element('bodies-note');
  bodiesNote.hidden = !(requestTruncated || responseTruncated);
  bodiesNote.textContent = requestTruncated || responseTruncated ? 'JSON recortado' : '';

  renderBackend(card);
  renderExecution(card, card.execution, runtime);
  renderQueries(card);

  const evidence = element('evidence');
  evidence.replaceChildren();
  for (const item of card.evidence) {
    const chip = document.createElement('span');
    chip.className = `chip ${item.toLowerCase()}`;
    chip.textContent = item;
    evidence.append(chip);
  }

  const note = element('note');
  note.hidden = card.note === null;
  note.textContent = card.note ?? '';
  element('status').textContent = statusLabel(card);
  if (codeMode && codeEvidenceCardId !== null && card.id === codeEvidenceCardId)
    renderCodeEvidence(card);
}

window.addEventListener('DOMContentLoaded', () => {
  const domListeners = new AbortController();
  element('panel-close-save').addEventListener(
    'click',
    () => void runPanelCloseAction('save', 'guard'),
    {
      signal: domListeners.signal,
    },
  );
  element('panel-close-discard').addEventListener(
    'click',
    () => void runPanelCloseAction('discard', 'guard'),
    {
      signal: domListeners.signal,
    },
  );
  element('panel-close-cancel').addEventListener(
    'click',
    () => {
      const fromMain = panelCloseSource === 'main';
      hidePanelCloseGuard();
      ipcRenderer.send(BROWSER_PANEL_CHANNELS.mapCloseDecision, { decision: 'cancel' });
      if (fromMain) ipcRenderer.send(BROWSER_PANEL_CHANNELS.codeResult, false);
    },
    { signal: domListeners.signal },
  );
  document
    .getElementById('panel-detach')
    ?.addEventListener('click', () => ipcRenderer.send(BROWSER_PANEL_CHANNELS.detach), {
      signal: domListeners.signal,
    });
  document
    .getElementById('panel-attach')
    ?.addEventListener('click', () => ipcRenderer.send(BROWSER_PANEL_CHANNELS.attach), {
      signal: domListeners.signal,
    });

  const resize = element<HTMLButtonElement>('panel-resize');
  const syncPanelWidth = (): void => {
    resize.setAttribute('aria-valuenow', String(window.innerWidth));
  };
  syncPanelWidth();
  window.addEventListener('resize', syncPanelWidth, { signal: domListeners.signal });
  let resizeStartX = 0;
  let resizeStartWidth = 0;
  let resizePointerId = -1;
  let lastResizeX = 0;
  let pendingResizeWidth: number | null = null;
  let resizeFrame = 0;
  let resizing = false;
  const flushResizeWidth = (): void => {
    resizeFrame = 0;
    if (pendingResizeWidth === null) return;
    const nextWidth = pendingResizeWidth;
    pendingResizeWidth = null;
    if (nextWidth === window.innerWidth) return;
    ipcRenderer.send(BROWSER_PANEL_CHANNELS.resize, nextWidth);
  };
  const setResizeWidth = (width: number): void => {
    pendingResizeWidth = Math.max(160, Math.min(1200, Math.round(width)));
    if (resizeFrame === 0) resizeFrame = requestAnimationFrame(flushResizeWidth);
  };
  const finishResize = (): void => {
    if (!resizing) return;
    resizing = false;
    document.body.classList.remove('is-panel-resizing');
    resize.classList.remove('is-active');
    if (resize.hasPointerCapture(resizePointerId)) resize.releasePointerCapture(resizePointerId);
    if (resizeFrame !== 0) {
      cancelAnimationFrame(resizeFrame);
      flushResizeWidth();
    }
  };
  resize.addEventListener(
    'pointerdown',
    (event) => {
      if (document.body.classList.contains('is-detached') || event.button !== 0) return;
      event.preventDefault();
      resizing = true;
      resizePointerId = event.pointerId;
      resizeStartX = event.screenX;
      lastResizeX = event.screenX;
      resizeStartWidth = element('panel').getBoundingClientRect().width;
      resize.classList.add('is-active');
      document.body.classList.add('is-panel-resizing');
      resize.setPointerCapture(event.pointerId);
    },
    { signal: domListeners.signal },
  );
  resize.addEventListener(
    'pointermove',
    (event) => {
      if (!resizing || event.pointerId !== resizePointerId) return;
      if ((event.buttons & 1) === 0 || document.body.classList.contains('is-detached')) {
        finishResize();
        return;
      }
      if (event.screenX === lastResizeX) return;
      lastResizeX = event.screenX;
      setResizeWidth(resizeStartWidth + resizeStartX - event.screenX);
    },
    { signal: domListeners.signal },
  );
  resize.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId === resizePointerId) finishResize();
    },
    { signal: domListeners.signal },
  );
  resize.addEventListener('pointercancel', finishResize, { signal: domListeners.signal });
  resize.addEventListener('lostpointercapture', finishResize, { signal: domListeners.signal });
  resize.addEventListener(
    'keydown',
    (event) => {
      if (document.body.classList.contains('is-detached')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      const width = pendingResizeWidth ?? window.innerWidth;
      setResizeWidth(width + (event.key === 'ArrowLeft' ? 16 : -16));
    },
    { signal: domListeners.signal },
  );
  document.getElementById('request-search')?.addEventListener(
    'input',
    () => {
      render(currentCard, currentRuntime, currentMode);
    },
    { signal: domListeners.signal },
  );
  document.querySelectorAll<HTMLButtonElement>('.mode[data-mode]').forEach((button) => {
    button.addEventListener(
      'click',
      () => {
        const mode = button.dataset.mode;
        if (isMode(mode)) {
          ipcRenderer.send(BROWSER_PANEL_CHANNELS.setMode, mode);
        }
      },
      { signal: domListeners.signal },
    );
  });

  const codeModeButton = element<HTMLButtonElement>('code-mode');
  const setCodeView = (active: boolean): void => {
    codeMode = active;
    codeModeButton.setAttribute('aria-checked', String(active));
    document.body.classList.toggle('code-mode', active);
    if (active) {
      setCodeError(null);
      void reloadCodeTree(false);
    } else {
      codeLoadSequence += 1;
      element('code-editor').hidden = true;
      void runCodeCommand({ action: 'clear-highlight' }, false);
    }
  };
  codeModeButton.addEventListener('click', () => setCodeView(!codeMode), {
    signal: domListeners.signal,
  });
  element('code-refresh').addEventListener('click', () => void reloadCodeTree(), {
    signal: domListeners.signal,
  });
  element('code-search').addEventListener('input', renderCodeTree, { signal: domListeners.signal });
  element('code-computed-search').addEventListener('input', renderCodeComputed, {
    signal: domListeners.signal,
  });
  document.querySelectorAll<HTMLButtonElement>('[data-code-tab]').forEach((button) => {
    button.addEventListener('click', () => showCodeTab(button.dataset.codeTab ?? 'styles'), {
      signal: domListeners.signal,
    });
  });
  document
    .querySelectorAll<HTMLButtonElement>('#code-actions button[data-code-action]')
    .forEach((button) => {
      button.addEventListener(
        'click',
        () => {
          const nodeId = codeSelectedId;
          const node = codeCurrentNode;
          if (nodeId === null || node === null) return;
          const action = button.dataset.codeAction;
          if (action === 'edit-attribute') {
            const attribute = node.attributes[0];
            openCodeEditor(
              'attribute',
              'Editar atributo (nombre="valor")',
              attribute === undefined ? 'nombre="valor"' : `${attribute.name}="${attribute.value}"`,
            );
          } else if (action === 'edit-text') {
            openCodeEditor('text', 'Editar texto', node.value ?? '');
          } else if (action === 'edit-html') {
            openCodeEditor('html', 'Editar HTML externo', codeCurrentDetail?.outerHTML ?? '');
          } else if (
            action === 'highlight' ||
            action === 'scroll' ||
            action === 'duplicate' ||
            action === 'toggle-hidden' ||
            action === 'remove'
          ) {
            void runCodeCommand({ action, nodeId });
          } else if (action === 'move') {
            const parentId = Number(element<HTMLInputElement>('code-parent-id').value);
            const rawBefore = element<HTMLInputElement>('code-before-id').value;
            const beforeId = rawBefore === '' ? null : Number(rawBefore);
            if (!Number.isInteger(parentId) || parentId <= 0) {
              setCodeError('Indica un ID válido para el nodo padre.');
              return;
            }
            void runCodeCommand({ action, nodeId, parentId, beforeId });
          }
        },
        { signal: domListeners.signal },
      );
    });
  element('code-editor-cancel').addEventListener(
    'click',
    () => {
      element('code-editor').hidden = true;
    },
    { signal: domListeners.signal },
  );
  element('code-editor-save').addEventListener(
    'click',
    () => {
      const editor = element('code-editor');
      const nodeId = codeSelectedId;
      const value = element<HTMLTextAreaElement>('code-editor-input').value;
      if (nodeId === null) return;
      const action = editor.dataset.action;
      if (action === 'attribute') {
        const match = /^([^\s=]+)\s*=\s*([\s\S]*)$/.exec(value.trim());
        if (match === null) {
          setCodeError('Escribe el atributo como nombre="valor".');
          return;
        }
        const attributeValue = (match[2] ?? '').replace(/^(["'])([\s\S]*)\1$/, '$2');
        void runCodeCommand({
          action: 'edit-attribute',
          nodeId,
          name: match[1] ?? '',
          value: attributeValue,
        });
      } else if (action === 'style') {
        const rawRange = editor.dataset.range;
        const styleSheetId = editor.dataset.styleSheetId;
        if (rawRange === undefined || styleSheetId === undefined) return;
        void runCodeCommand({
          action: 'set-style-property',
          nodeId,
          name: editor.dataset.name ?? '',
          value,
          styleSheetId,
          range: JSON.parse(rawRange) as InspectionCodeCommand['range'],
        });
      } else if (action === 'text') {
        void runCodeCommand({ action: 'edit-text', nodeId, value });
      } else if (action === 'html') {
        void runCodeCommand({ action: 'edit-html', nodeId, html: value });
      }
      editor.hidden = true;
    },
    { signal: domListeners.signal },
  );
  element<HTMLSelectElement>('code-state').addEventListener(
    'change',
    (event) => {
      const value = (event.target as HTMLSelectElement).value as InspectionCodePseudoState | '';
      if (codeSelectedId === null) return;
      void runCodeCommand(
        { action: 'force-state', nodeId: codeSelectedId, state: value === '' ? null : value },
        false,
      );
    },
    { signal: domListeners.signal },
  );
  element('code-copy-path').addEventListener(
    'click',
    () => {
      const path = codeCurrentDetail?.jsPath;
      if (path === null || path === undefined) return;
      void navigator.clipboard.writeText(path).catch(() => undefined);
    },
    { signal: domListeners.signal },
  );

  const onData = (_event: IpcRendererEvent, state: InspectionPanelState): void => {
    renderRuntime(state.runtime);
    renderModes(state.mode);
    render(state.card, state.runtime, state.mode);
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
  const onPanelCloseBlocked = (_event: IpcRendererEvent, paths: unknown): void => {
    if (!Array.isArray(paths)) return;
    const valid = paths.filter((path): path is string => typeof path === 'string');
    showPanelCloseGuard(valid);
  };
  const onPanelCodeAction = (_event: IpcRendererEvent, action: unknown): void => {
    if (action !== 'save' && action !== 'discard') return;
    showPanelCloseGuard(
      [...codeBuffers.values()].filter((buffer) => buffer.dirty).map((buffer) => buffer.path),
    );
    void runPanelCloseAction(action, 'main');
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!element('panel-close-guard').hidden) {
      if (event.key === 'Escape') {
        event.preventDefault();
        element<HTMLButtonElement>('panel-close-cancel').click();
      } else if ((event.ctrlKey || event.metaKey) && (event.key === 's' || event.key === 'S')) {
        event.preventDefault();
        element<HTMLButtonElement>('panel-close-save').click();
      }
      return;
    }
    if (event.key === 'Shift') shellPreferences.setShiftHeld(true);
    if (
      codeMode &&
      !element('code-editor').hidden &&
      (event.ctrlKey || event.metaKey) &&
      (event.key === 's' || event.key === 'S')
    ) {
      event.preventDefault();
      element<HTMLButtonElement>('code-editor-save').click();
      return;
    }
    if (!(event.ctrlKey || event.metaKey)) return;
    if (event.key !== 's' && event.key !== 'S') return;
    event.preventDefault();
    savePanelCodeFromKeyboard();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'Shift') shellPreferences.setShiftHeld(false);
  };
  const onBlur = (): void => {
    finishResize();
    shellPreferences.setShiftHeld(false);
  };

  ipcRenderer.on(BROWSER_PANEL_CHANNELS.data, onData);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.preferences, onPreferences);
  ipcRenderer.on(SHELL_CHANNELS.state, onShellState);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.shift, onShift);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.mapCloseBlocked, onPanelCloseBlocked);
  ipcRenderer.on(BROWSER_PANEL_CHANNELS.codeAction, onPanelCodeAction);
  window.addEventListener('keydown', onKeyDown, { signal: domListeners.signal });
  window.addEventListener('keyup', onKeyUp, { signal: domListeners.signal });
  window.addEventListener('blur', onBlur, { signal: domListeners.signal });
  shellPreferences.syncProvenanceActive();
  syncPanelDirtyPaths();

  window.addEventListener(
    'unload',
    () => {
      domListeners.abort();
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.data, onData);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.preferences, onPreferences);
      ipcRenderer.removeListener(SHELL_CHANNELS.state, onShellState);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.shift, onShift);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.mapCloseBlocked, onPanelCloseBlocked);
      ipcRenderer.removeListener(BROWSER_PANEL_CHANNELS.codeAction, onPanelCodeAction);
    },
    { once: true },
  );
  ipcRenderer.send(BROWSER_PANEL_CHANNELS.ready);
});
