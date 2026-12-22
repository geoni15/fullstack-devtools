import { z } from 'zod';
import type { FlowJsonMovement, FlowMapState, FlowNode, FlowRequestDetail, FlowRequestState, FlowJsonState } from './flow';
import { ERROR_CODES } from './errors';
import type { CodeLocation } from './model';

export const MAP_TOOL_CHANNELS = {
  ready: 'map-tool:ready',
  state: 'map-tool:state',
  command: 'map-tool:command',
} as const;

export type MapInfoTone = 'neutral' | 'request' | 'response' | 'sql' | 'runtime' | 'warning';

export interface MapInfoRow {
  label: string;
  value: string;
}

export interface MapInfoEditor {
  path: string;
  value: string;
  dirty: boolean;
  loading: boolean;
  error: string | null;
  conflict: boolean;
}

export interface MapInfoAction {
  kind: 'focus-node' | 'reveal-location' | 'load-code' | 'save-code' | 'reload-code' | 'overwrite-code' | 'highlight-node';
  nodeId?: string;
  path?: string;
  location?: CodeLocation;
}

export interface MapInfoSection {
  id: string;
  label: string;
  text: string;
  expanded: boolean;
  editor?: MapInfoEditor;
}

export interface MapInfoCard {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  status: string;
  tone: MapInfoTone;
  chips: string[];
  rows: MapInfoRow[];
  sections: MapInfoSection[];
  location: CodeLocation | null;
  action: MapInfoAction | null;
}

export interface MapCodeBuffer {
  path: string;
  text: string;
  baseMtimeMs: number;
  dirty: boolean;
  loading: boolean;
  error: string | null;
  conflict: boolean;
}

export interface MapCellSelection {
  tableId: string;
  column: string;
  rowIndex: number | null;
}

export interface MapToolState {
  selectedNodeId: string | null;
  focusNodeId: string | null;
  selectedCell: MapCellSelection | null;
  expandedNodes: string[];
  expandedSections: string[];
  traceShown: number;
  codeBuffers: Record<string, MapCodeBuffer>;
}

export const DEFAULT_MAP_TOOL_STATE: MapToolState = {
  selectedNodeId: null,
  focusNodeId: null,
  selectedCell: null,
  expandedNodes: [],
  expandedSections: [],
  traceShown: 20,
  codeBuffers: {},
};

const boundedId = z.string().min(1).max(4096);
const boundedPath = z.string().min(1).max(4096);
const boundedText = z.string().max(16_000_000);
const rowIndex = z.number().int().min(0).max(10_000_000).nullable();
const locationSchema = z.strictObject({
  path: boundedPath,
  line: z.number().int().min(1).max(10_000_000),
  endLine: z.number().int().min(1).max(10_000_000).nullable(),
});

export type MapToolCommand =
  | { type: 'select-node'; nodeId: string }
  | { type: 'focus-node'; nodeId: string }
  | { type: 'clear-selection' }
  | { type: 'toggle-node'; nodeId: string }
  | { type: 'toggle-section'; key: string }
  | { type: 'set-trace-shown'; count: number }
  | { type: 'select-cell'; tableId: string; column: string; rowIndex: number | null }
  | { type: 'load-code'; path: string; revealLine: number | null }
  | { type: 'input-code'; path: string; value: string }
  | { type: 'save-code'; path: string }
  | { type: 'reload-code'; path: string }
  | { type: 'overwrite-code'; path: string }
  | { type: 'save-all-code' }
  | { type: 'discard-all-code' }
  | { type: 'reveal-location'; location: CodeLocation }
  | { type: 'highlight-node'; nodeId: string };

export const MAP_TOOL_COMMAND_SCHEMA = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('select-node'), nodeId: boundedId }),
  z.strictObject({ type: z.literal('focus-node'), nodeId: boundedId }),
  z.strictObject({ type: z.literal('clear-selection') }),
  z.strictObject({ type: z.literal('toggle-node'), nodeId: boundedId }),
  z.strictObject({ type: z.literal('toggle-section'), key: z.string().regex(/^(node|sql|json|code|req|route):/).max(8192) }),
  z.strictObject({ type: z.literal('set-trace-shown'), count: z.number().int().min(1).max(100_000) }),
  z.strictObject({ type: z.literal('select-cell'), tableId: boundedId, column: boundedId, rowIndex }),
  z.strictObject({ type: z.literal('load-code'), path: boundedPath, revealLine: z.number().int().min(1).max(10_000_000).nullable() }),
  z.strictObject({ type: z.literal('input-code'), path: boundedPath, value: boundedText }),
  z.strictObject({ type: z.literal('save-code'), path: boundedPath }),
  z.strictObject({ type: z.literal('reload-code'), path: boundedPath }),
  z.strictObject({ type: z.literal('overwrite-code'), path: boundedPath }),
  z.strictObject({ type: z.literal('save-all-code') }),
  z.strictObject({ type: z.literal('discard-all-code') }),
  z.strictObject({ type: z.literal('reveal-location'), location: locationSchema }),
  z.strictObject({ type: z.literal('highlight-node'), nodeId: boundedId }),
]);

export interface MapToolProjectionInput {
  map: FlowMapState;
  json: FlowJsonState;
  requests: FlowRequestState;
  tools: MapToolState;
}

const NODE_LABELS: Record<FlowNode['type'], string> = {
  file: 'Archivo',
  structure: 'Estructura',
  asset: 'Recurso',
  element: 'Elemento',
  handler: 'Manejador',
  request: 'Petición',
  route: 'Ruta',
  function: 'Función',
  query: 'Consulta',
  table: 'Tabla',
  database: 'Base de datos',
};

const EVENT_LABELS: Record<string, string> = {
  click: 'Clic',
  dblclick: 'Doble clic',
  contextmenu: 'Menú contextual',
  submit: 'Envío',
  input: 'Entrada',
  change: 'Cambio',
  focus: 'Foco',
  blur: 'Pérdida de foco',
  keydown: 'Tecla',
  hover: 'Hover',
  scroll: 'Desplazamiento',
};

function clock(at: number): string {
  return new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(at);
}

function weight(node: FlowNode): string | null {
  const value = node.weight;
  if (value === null || value === undefined || value.bytes === null) return null;
  if (value.bytes < 1024) return `${String(value.bytes)} B`;
  if (value.bytes < 1024 * 1024) return `${(value.bytes / 1024).toFixed(1)} KiB`;
  return `${(value.bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function locationFor(node: FlowNode): CodeLocation | null {
  if (node.file === null || node.line === null) return null;
  return { path: node.file, line: node.line, endLine: node.endLine };
}

function push(rows: MapInfoRow[], label: string, value: string | number | boolean | null | undefined): void {
  if (value === null || value === undefined || value === '') return;
  rows.push({ label, value: String(value) });
}

function formattedBody(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body), null, 2);
  } catch {
    return body;
  }
}

function nodeMovements(node: FlowNode, json: FlowJsonState): FlowJsonMovement[] {
  const movementsById = new Map(json.movements.map((movement) => [movement.id, movement]));
  const own = (node.jsonMovements ?? []).map((movement) => movementsById.get(movement.id) ?? movement);
  if (own.length > 0) return own;
  return json.movements.filter((movement) =>
    (movement.file !== null && movement.file === node.file && movement.line === node.line) ||
    (movement.path !== null && movement.path === node.path && movement.method !== null && movement.method === node.method),
  );
}

function requestsFor(node: FlowNode, requests: FlowRequestState): FlowRequestDetail[] {
  const ids = new Set(node.requestIds);
  const byId = requests.requests.filter((request) => ids.has(request.id));
  if (byId.length > 0 || ids.size > 0) return byId;
  return requests.requests.filter((request) =>
    node.path !== null && request.path === node.path && (node.method === null || request.method === node.method),
  );
}

function jsonSection(movement: FlowJsonMovement, expanded: boolean): MapInfoSection {
  const body = movement.body;
  const formatted = body === null ? '' : formattedBody(body);
  return {
    id: `json:${movement.id}`,
    label: `JSON · ${movement.kind} · ${clock(movement.at)}`,
    text: body === null
      ? movement.bodyOmitted === true
        ? 'Cuerpo pendiente de rehidratación.'
        : 'Sin cuerpo visible.'
      : formatted,
    expanded,
  };
}

function requestSection(request: FlowRequestDetail, expanded: boolean): MapInfoSection {
  const requestBody = request.requestBody?.text ?? null;
  const responseBody = request.responseBody?.text ?? null;
  const requestText = requestBody === null
    ? request.requestBodyOmitted === true ? 'Cuerpo pendiente de rehidratación.' : 'Sin cuerpo de petición.'
    : formattedBody(requestBody);
  const responseText = responseBody === null
    ? request.responseBodyOmitted === true ? 'Cuerpo pendiente de rehidratación.' : 'Sin cuerpo de respuesta.'
    : formattedBody(responseBody);
  const headers = Object.entries(request.headers).map(([key, value]) => `${key}: ${value}`).join('\n');
  const responseHeaders = Object.entries(request.responseHeaders).map(([key, value]) => `${key}: ${value}`).join('\n');
  return {
    id: `req:${request.id}`,
    label: `Petición · ${request.method} ${request.path}`,
    text: [
      `ESTADO: ${request.statusCode === null ? 'pendiente' : String(request.statusCode)}`,
      `ORIGEN: ${request.origin}`,
      `INICIADOR: ${request.initiator?.frames.map((frame) => `${frame.functionName ?? '(anónimo)'} ${frame.url}:${String(frame.line)}`).join('\n') ?? 'no disponible'}`,
      '',
      'CABECERAS',
      headers,
      '',
      'CUERPO DE PETICIÓN',
      requestText,
      '',
      'CABECERAS DE RESPUESTA',
      responseHeaders,
      '',
      'CUERPO DE RESPUESTA',
      responseText,
    ].join('\n'),
    expanded,
  };
}

function codeSection(node: FlowNode, tools: MapToolState): MapInfoSection | null {
  if (node.file === null) return null;
  const id = `code:${node.id}`;
  const buffer = tools.codeBuffers[node.file];
  return {
    id,
    label: `Código · ${node.file}`,
    text: '',
    expanded: tools.expandedSections.includes(id),
    editor: {
      path: node.file,
      value: buffer?.text ?? '',
      dirty: buffer?.dirty ?? false,
      loading: buffer?.loading ?? true,
      error: buffer?.error ?? null,
      conflict: buffer?.conflict ?? false,
    },
  };
}

export function buildMapTraceCard(node: FlowNode): MapInfoCard {
  const events = [...(node.events ?? [])].sort((left, right) => right.lastSeen - left.lastSeen);
  const rows: MapInfoRow[] = [];
  push(rows, 'Tipo', NODE_LABELS[node.type]);
  push(rows, 'Selector', node.selector);
  push(rows, 'Eventos', events.length === 0 ? null : events.map((event) => `${EVENT_LABELS[event.event] ?? event.event} ×${String(event.count)}`).join(' · '));
  push(rows, 'Última interacción', events.length === 0 ? node.lastSeen : clock(Math.max(...events.map((event) => event.lastSeen))));
  push(rows, 'Archivo', node.file);
  push(rows, 'Línea', node.line);
  push(rows, 'Manejadores', node.handlers?.map((handler) => handler.name ?? handler.event).join(' · '));
  push(rows, 'Peticiones', node.requestIds.length);
  return {
    id: `trace:${node.id}`,
    eyebrow: `INTERACCIÓN · ${NODE_LABELS[node.type]}`,
    title: node.title,
    subtitle: node.subtitle ?? (events[0] === undefined ? 'Sin eventos observados' : `${clock(events[0].lastSeen)} · ${EVENT_LABELS[events[0].event] ?? events[0].event}`),
    status: node.evidence.includes('RUNTIME') ? 'RUNTIME' : 'STATIC',
    tone: node.evidence.includes('RUNTIME') ? 'runtime' : 'neutral',
    chips: node.evidence,
    rows,
    sections: [],
    location: locationFor(node),
    action: { kind: 'focus-node', nodeId: node.id },
  };
}

export function buildMapNodeCard(node: FlowNode, input: MapToolProjectionInput): MapInfoCard {
  const rows: MapInfoRow[] = [];
  const movements = nodeMovements(node, input.json);
  const requests = requestsFor(node, input.requests);
  push(rows, 'Tipo', NODE_LABELS[node.type]);
  push(rows, 'Selector', node.selector);
  push(rows, 'Archivo', node.file);
  push(rows, 'Líneas', node.line === null ? null : `${String(node.line)}${node.endLine === null ? '' : `–${String(node.endLine)}`}`);
  push(rows, 'Método y ruta', node.method === null && node.path === null ? null : `${node.method ?? ''} ${node.path ?? ''}`.trim());
  push(rows, 'Estado HTTP', node.statusCode);
  push(rows, 'Duración', node.durationMs === null || node.durationMs === undefined ? null : `${String(node.durationMs)} ms`);
  push(rows, 'Manejadores', node.handlers?.map((handler) => handler.name ?? handler.event).join(' · '));
  push(rows, 'Eventos', node.events?.map((event) => `${EVENT_LABELS[event.event] ?? event.event} ×${String(event.count)}`).join(' · '));
  push(rows, 'Tablas leídas', node.tablesRead?.join(', '));
  push(rows, 'Tablas escritas', node.tablesWritten?.join(', '));
  push(rows, 'Motor', node.engine);
  push(rows, 'Base de datos', node.database);
  push(rows, 'Peso', weight(node));
  push(rows, 'Evidencia', node.evidence.join(' / '));
  push(rows, 'Nota', node.note);
  const sections: MapInfoSection[] = [];
  if (node.sql !== null && node.sql !== undefined) {
    const result = node.result ?? null;
    const text = result === null
      ? node.sql
      : `${node.sql}\n\n${result.columns.join('\t')}\n${result.rows.map((row) => row.map((cell) => cell === null ? 'NULL' : String(cell)).join('\t')).join('\n')}${result.truncated ? '\nMUESTRA RECORTADA' : ''}`;
    sections.push({ id: `sql:${node.id}`, label: `SQL · ${node.operation ?? 'consulta'}`, text, expanded: input.tools.expandedSections.includes(`sql:${node.id}`) });
  }
  for (const movement of movements) sections.push(jsonSection(movement, input.tools.expandedSections.includes(`json:${movement.id}`)));
  for (const request of requests) sections.push(requestSection(request, input.tools.expandedSections.includes(`req:${request.id}`)));
  const code = codeSection(node, input.tools);
  if (code !== null) sections.push(code);
  return {
    id: `detail:${node.id}`,
    eyebrow: `DETALLE · ${NODE_LABELS[node.type]}`,
    title: node.title,
    subtitle: node.subtitle ?? '',
    status: node.statusCode === null || node.statusCode === undefined ? '' : String(node.statusCode),
    tone: node.type === 'query' || node.type === 'table' ? 'sql' : node.evidence.includes('RUNTIME') ? 'runtime' : 'neutral',
    chips: [...node.evidence, ...(node.backendObserved === true ? ['BACKEND OBSERVADO'] : [])],
    rows,
    sections,
    location: locationFor(node),
    action: { kind: 'highlight-node', nodeId: node.id },
  };
}

export function buildMapCellCard(node: FlowNode, tableId: string, column: string, rowIndex: number | null): MapInfoCard | null {
  if (node.type !== 'table' || node.result === null || node.result === undefined) return null;
  const result = node.result;
  const location = locationFor(node);
  const columnIndex = result.columns.findIndex((name) => name.toLowerCase() === column.toLowerCase());
  if (columnIndex < 0) return null;
  const value = rowIndex === null ? null : result.rows[rowIndex]?.[columnIndex] ?? null;
  return {
    id: `cell:${tableId}:${column}:${rowIndex === null ? 'all' : String(rowIndex)}`,
    eyebrow: 'CELDA SQL',
    title: `${result.columns[columnIndex] ?? column}`,
    subtitle: rowIndex === null ? 'Columna completa' : `Fila ${String(rowIndex + 1)}`,
    status: '',
    tone: 'sql',
    chips: ['RUNTIME'],
    rows: [
      { label: 'Tabla', value: node.title },
      { label: 'Columna', value: result.columns[columnIndex] ?? column },
      { label: 'Valor', value: value === null ? 'NULL' : String(value) },
      { label: 'Filas observadas', value: String(result.rowCount) },
    ],
    sections: [],
    location,
    action: location === null ? null : { kind: 'reveal-location', location },
  };
}

export function buildMapProjection(input: MapToolProjectionInput): { traces: MapInfoCard[]; detail: MapInfoCard[] } {
  const nodes = input.map.snapshot?.nodes ?? [];
  const traces = nodes
    .filter((node) => node.type === 'element' || node.type === 'structure' || node.type === 'asset')
    .filter((node) => (node.events?.length ?? 0) > 0 || node.traceIds.length > 0)
    .sort((left, right) => right.lastSeen - left.lastSeen)
    .map((node) => buildMapTraceCard(node));
  const node = nodes.find((candidate) => candidate.id === input.tools.selectedNodeId) ?? null;
  const detail: MapInfoCard[] = [];
  if (node !== null) {
    detail.push(buildMapNodeCard(node, input));
    if (input.tools.selectedCell !== null && input.tools.selectedCell.tableId === node.id) {
      const cell = buildMapCellCard(node, input.tools.selectedCell.tableId, input.tools.selectedCell.column, input.tools.selectedCell.rowIndex);
      if (cell !== null) detail.push(cell);
    }
  }
  return { traces, detail };
}

export function mergeMapJsonState(current: FlowJsonState, incoming: FlowJsonState): FlowJsonState {
  const bodies = new Map(current.movements.filter((movement) => movement.body !== null).map((movement) => [movement.id, movement.body]));
  return {
    capture: incoming.capture,
    movements: incoming.movements.map((movement) =>
      movement.body === null && movement.bodyOmitted === true && bodies.has(movement.id)
        ? { ...movement, body: bodies.get(movement.id) ?? null, bodyOmitted: false }
        : movement,
    ),
  };
}

export function mergeMapRequestState(current: FlowRequestState, incoming: FlowRequestState): FlowRequestState {
  const requests = new Map(current.requests.map((request) => [request.id, request]));
  return {
    requests: incoming.requests.map((request) => {
      const previous = requests.get(request.id);
      if (previous === undefined) return request;
      return {
        ...request,
        requestBody: request.requestBody ?? (request.requestBodyOmitted === true ? previous.requestBody : null),
        responseBody: request.responseBody ?? (request.responseBodyOmitted === true ? previous.responseBody : null),
        requestBodyOmitted: request.requestBody !== null || (request.requestBodyOmitted === true && previous.requestBody !== null) ? false : request.requestBodyOmitted,
        responseBodyOmitted: request.responseBody !== null || (request.responseBodyOmitted === true && previous.responseBody !== null) ? false : request.responseBodyOmitted,
      };
    }),
  };
}

export function mapToolError(code: string, message: string): { code: string; message: string } {
  return { code: code || ERROR_CODES.INTERNAL, message };
}
