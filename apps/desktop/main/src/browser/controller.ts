import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserWindow, WebContentsView, type WebContents } from 'electron';
import {
  BdtError,
  BROWSER_BOUNDS_SCHEMA,
  BROWSER_CHROME_CHANNELS,
  BROWSER_PANEL_CHANNELS,
  CODE_LOCATION_REQUEST_SCHEMA,
  SHELL_CHANNELS,
  DEFAULT_SHELL_STATE,
  ERROR_CODES,
  IPC_CHANNELS,
  INSPECTION_MODES,
  emptySecurityReport,
  elementSelectorLabel,
  elementSizeLabel,
  elementStyleGroups,
  handlerLabel,
  handlerProfileTags,
  requestStatusView,
  sameSourceLocation,
  stripQuery,
  type ActivityCategory,
  type ActivityEvent,
  type ActivityTone,
  type BrowserBounds,
  type BrowserChromeState,
  type BrowserConfig,
  type BrowserEvent,
  type BrowserSnapshot,
  type BrowserState,
  type BrowserTargetsRequest,
  type CapturedBody,
  type CapturedRequest,
  type CodeLocation,
  type CodeLocationRequest,
  type ConsoleEntry,
  type ConsoleLevel,
  type ConsoleSource,
  type FlowJsonCaptureState,
  type FlowJsonMovement,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type FlowSqlCaptureState,
  type InspectionBackend,
  type InspectionCard,
  type InspectionCodeBlock,
  type InspectionCodeCommand,
  type InspectionCodeDetail,
  type InspectionCodeTreeResult,
  type InspectionCorrelation,
  type InspectionElement,
  type InspectionExecution,
  type InspectionHandler,
  type InspectionMode,
  type InspectionRequest,
  type InspectionRequestBackend,
  type InspectionRequestPhase,
  type InspectionRuntime,
  type InspectionSqlQuery,
  type InspectionSqlResult,
  type ProvenanceTextSegment,
  type ProvenanceValue,
  type RequestInitiator,
  type SecurityScanReport,
  type ShellPreferences,
  type ShellState,
  type ShellToolId,
  type ShellToolState,
  type ShellView,
  type UiTheme,
} from '@bdt/protocol';
import {
  RequestBuffer,
  findJsonTextMatches,
  jsonMatchConfidence,
  maskUrl,
  sanitizeJsonBody,
  type JsonTextMatch,
  type RawInitiator,
} from '@bdt/network-capture';
import type { StaticRoute } from '@bdt/routes-index';
import { analyzeSql } from '@bdt/sql-analyzer';
import { createRootScope, type RootScope } from '../fs/root-guard';
import { toPosixPath } from '../fs/posix';
import { normalizeCodeLocation } from '../code-location';
import type { Logger } from '../logger';
import type { MapToolBridge } from '../map-tool-bridge';
import { AppLauncher, findFreeLoopbackPort, isUrlReachable } from '../process/app-launcher';
import { parseAppLaunch, type LaunchProgram } from '../process/launch-command';
import { hardenSession } from '../security';
import { cloneInspectionSqlResult } from './sql-result';
import { applyWindowControlsOverlay, windowFrameOptions } from '../window-frame';
import {
  ClickInspector,
  type ClickResolution,
  type HoverElementInfo,
  type HoverResolution,
  type HoverTipCode,
  type HoverTipData,
  type HoverTipRow,
  type HoverTipTone,
  type InspectorClickSignal,
  type InspectorHoverSignal,
  type InspectorRevealSignal,
  type InspectorTextNode,
  type InspectorSignal,
} from './click-inspector';
import { databaseHintLabel, pickDatabaseHint } from './database-hints';
import { parseBrowserTargets } from './endpoints';
import { buildFlowSnapshot, type FlowRuntimeSql } from './flow-graph';
import { FlowLedger } from './flow-ledger';
import type { CapturedJsonExecution, JsonCaptureInfo } from './json-capture';
import { UnifiedWindow } from './unified-window';
import { InspectionPanel } from './inspection-panel';
import { InteractionLedger } from './interaction-ledger';
import { NodeInspector, type SqlObservation } from './node-inspector';
import { NodeWeightMeter, textBytes, type RequestWeight } from './node-weight';
import {
  INVENTORY_SCRIPT,
  parseInventory,
  type PageControl,
  type PageElementRef,
} from './page-inventory';
import { BackendRouteIndex, isRouteSource, type DatabaseHint } from './routes';
import { SecurityScanner } from './security-scan';
import { readCodeBlock } from './source-snippet';
import type { CapturedSqlExecution, SqlCaptureInfo } from './sql-capture';
import {
  buildProvenanceValues,
  type RuntimeDataInfo,
  type RuntimeFunctionInfo,
  type RuntimeProvenance,
  type RuntimeRenderInfo,
  type RuntimeRequestInfo,
} from './runtime-provenance';
import { RuntimeHandlerLedger } from './runtime-handler-ledger';
import { RuntimeLinkLedger, type RuntimeLinkBasis } from './runtime-link-ledger';
import { joinNotes, normalizeSqlText, staticQueriesForRoute } from './sql-queries';
import { hashText } from './hash-text';
import { FRONTEND_FRAMEWORK_SCRIPT } from './stack-detection';
import { BROWSER_CHROME_HTML } from './ui-html';
import { WorkspaceSymbols, type ComponentSymbol } from './workspace-symbols';

interface CdpRequestWillBeSent {
  requestId: string;
  request: {
    url: string;
    method: string;
    headers?: Record<string, string>;
    postData?: string;
  };
  type?: string;
  timestamp: number;
  wallTime?: number;
  initiator?: RawInitiator | null;
  redirectResponse?: { status: number; mimeType?: string };
}

interface CdpResponseReceived {
  requestId: string;
  response: { status: number; mimeType?: string; headers?: Record<string, string> };
}

interface CdpLoadingFinished {
  requestId: string;
  timestamp: number;
}

interface CdpLoadingFailed {
  requestId: string;
  timestamp: number;
  errorText?: string;
  canceled?: boolean;
}

interface CdpRemoteObject {
  type?: string;
  subtype?: string;
  value?: unknown;
  unserializableValue?: string;
  description?: string;
  preview?: {
    properties?: {
      name?: string;
      type?: string;
      value?: string;
    }[];
    overflow?: boolean;
  };
}

interface CdpConsoleApiCalled {
  type: string;
  args?: unknown[];
  timestamp?: number;
  stackTrace?: { callFrames?: CdpStackFrame[] };
}

interface CdpStackFrame {
  url?: string;
  lineNumber?: number;
  columnNumber?: number;
}

interface CdpExceptionThrown {
  timestamp?: number;
  exceptionDetails?: {
    text?: string;
    url?: string;
    lineNumber?: number;
    columnNumber?: number;
    exception?: { description?: string };
    stackTrace?: { callFrames?: CdpStackFrame[] };
  };
}

interface CdpLogEntryAdded {
  entry?: {
    source?: string;
    level?: string;
    text?: string;
    url?: string;
    lineNumber?: number;
    timestamp?: number;
  };
}

interface ConsoleInput {
  source: ConsoleSource;
  level: ConsoleLevel;
  text: string;
  url?: string | null;
  file?: string | null;
  line?: number | null;
  column?: number | null;
  at?: number;
}

interface PendingRequest {
  storeId: string;
  startedAt: number;
  statusCode: number | null;
  mimeType: string | null;
}

interface InspectionSession {
  id: string;
  source: 'page' | 'code';
  clickedAt: number;
  card: InspectionCard;
  requests: Map<string, InspectionRequest>;
  initiators: Map<string, RequestInitiator | null>;
  selectedByUser: boolean;
  executions: InspectionExecution[];
  sqlObservations: SqlObservation[];
  timer: ReturnType<typeof setTimeout> | null;
  routeLookupPending: boolean;
}

interface BackendSource {
  code: InspectionBackend['code'];
  note: string | null;
}

export interface BrowserControllerOptions {
  getWorkspaceRoot(): string | null;
  getWorkspaceFiles(): readonly string[];
  revealCode(request: CodeLocationRequest): CodeLocation | null;
  chromePreloadPath: string;
  panelPreloadPath: string;
  unifiedPreloadPath: string;
  broadcastBrowserEvent?(event: BrowserEvent): void;
  setShellView?(view: ShellView): void;
  setShellPreferences?(preferences: ShellPreferences): void;
  getShellState?(): ShellState | null;
  setShellTool?(id: ShellToolId, state: ShellToolState): void;
  onMapClosed?(): void;
  onInspectorClosed?(): void;
  onMapReady?(sender: WebContents): void;
  mapTools: MapToolBridge;
}

const PARTITION = 'bdt-inspector';
const CHROME_PARTITION = 'bdt-chrome';
const FLUSH_INTERVAL_MS = 150;
const CDP_COMMAND_TIMEOUT_MS = 5000;
const CHROME_HEIGHT = 40;
const MIN_PANEL_WIDTH = 160;
const MAX_PANEL_WIDTH = 1200;
const MIN_PAGE_WIDTH = 240;
const INSPECTION_WINDOW_MS = 3000;
const INSPECTION_LEEWAY_MS = 150;
const HOVER_RESOLUTION_TTL_MS = 1000;
const FLOW_REFRESH_MS = 1000;
const JSON_PUSH_MS = 500;
const MAX_BACKEND_CODE_LINES = 80;
const MAX_ACTIVITY_DETAIL = 600;
const MAX_BODY_CHARS = 16000;
const CHROME_URL = `data:text/html;charset=utf-8,${encodeURIComponent(BROWSER_CHROME_HTML)}`;
const JSON_KIND_LABEL: Record<CapturedJsonExecution['kind'], string> = {
  request: 'enviado',
  response: 'devuelto',
  parse: 'leído',
  stringify: 'serializado',
};

function withTimeout<T>(command: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`El comando CDP ${label} no respondió a tiempo.`));
    }, CDP_COMMAND_TIMEOUT_MS);
    command.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function inventorySignature(controls: readonly PageControl[]): string {
  let hash = 0x811c9dc5;
  for (const control of controls) {
    const text = [
      control.key,
      control.kind,
      control.visible ? '1' : '0',
      control.disabled ? '1' : '0',
      control.text ?? '',
      control.ariaLabel ?? '',
      control.href ?? '',
      control.formAction ?? '',
      control.formMethod ?? '',
      control.formKey ?? '',
      control.handlers
        .map(
          (hint) =>
            `${hint.event}:${hint.source}:${hint.name ?? ''}:${hint.profile?.signature ?? ''}`,
        )
        .join(','),
    ].join('\u0000');
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    hash ^= 0x0a;
    hash = Math.imul(hash, 0x01000193);
  }
  return `${String(controls.length)}:${(hash >>> 0).toString(16)}`;
}

const PROCESS_ERROR_HINT = /(^|\W)(error|err!|exception|unhandled|fatal|failed|traceback)(\W|$)/i;

function processConsoleLevel(stream: 'stdout' | 'stderr', line: string): ConsoleLevel {
  if (stream === 'stdout') return 'log';
  return PROCESS_ERROR_HINT.test(line) ? 'error' : 'warn';
}

function consoleApiLevel(type: string): ConsoleLevel {
  switch (type) {
    case 'warning':
      return 'warn';
    case 'error':
    case 'assert':
      return 'error';
    case 'debug':
    case 'trace':
      return 'debug';
    case 'info':
      return 'info';
    default:
      return 'log';
  }
}

function consoleLogLevel(level: string | undefined): ConsoleLevel {
  switch (level) {
    case 'error':
      return 'error';
    case 'warning':
      return 'warn';
    case 'verbose':
      return 'debug';
    default:
      return 'info';
  }
}

function consoleTime(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 1e12 ? value : Date.now();
}

function previewText(preview: CdpRemoteObject['preview'], isArray: boolean): string | null {
  const properties = preview?.properties;
  if (!Array.isArray(properties) || properties.length === 0) {
    return null;
  }
  const parts: string[] = [];
  for (const property of properties) {
    const name = property.name ?? '';
    const value = property.value ?? property.type ?? '';
    parts.push(isArray && /^\d+$/.test(name) ? value : `${name}: ${value}`);
  }
  const body = parts.join(', ');
  return isArray ? `[${body}]` : `{ ${body} }`;
}

function remoteArgText(arg: unknown): string {
  if (typeof arg !== 'object' || arg === null) return '';
  const remote = arg as CdpRemoteObject;
  if (remote.value !== undefined) {
    if (typeof remote.value === 'string') return remote.value;
    if (remote.value === null) return 'null';
    if (typeof remote.value === 'object') {
      try {
        return JSON.stringify(remote.value);
      } catch {
        return String(remote.value);
      }
    }
    return String(remote.value);
  }
  if (typeof remote.unserializableValue === 'string') return remote.unserializableValue;
  const preview = previewText(remote.preview, remote.subtype === 'array');
  if (preview !== null) return preview;
  if (typeof remote.description === 'string') return remote.description;
  return typeof remote.type === 'string' ? remote.type : '';
}

function frameLocation(frame: CdpStackFrame | undefined): {
  url: string | null;
  line: number | null;
  column: number | null;
} {
  if (frame === undefined) {
    return { url: null, line: null, column: null };
  }
  return {
    url: typeof frame.url === 'string' && frame.url !== '' ? frame.url : null,
    line: typeof frame.lineNumber === 'number' ? frame.lineNumber + 1 : null,
    column: typeof frame.columnNumber === 'number' ? frame.columnNumber + 1 : null,
  };
}

function idleState(config: BrowserConfig | null = null, inspectionEnabled = true): BrowserState {
  return {
    config,
    connected: false,
    currentUrl: null,
    title: null,
    loading: false,
    captureActive: false,
    inspectionEnabled,
    requestCount: 0,
    error: null,
  };
}

function shorten(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

function normalizedSourceText(value: string | null): string {
  return value === null ? '' : value.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function hasJsonContentType(headers: Record<string, string> | undefined): boolean {
  if (headers === undefined) return false;
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() === 'content-type' && value.toLowerCase().includes('json')) {
      return true;
    }
  }
  return false;
}

function addEvidence(card: InspectionCard, evidence: 'RUNTIME' | 'STATIC'): void {
  if (!card.evidence.includes(evidence)) {
    card.evidence.push(evidence);
  }
}

const REQUEST_ORIGIN_LABEL: Record<CapturedRequest['origin'], string> = {
  backend: 'backend',
  frontend: 'frontend',
  external: 'externa',
};

function durationLabel(durationMs: number | null): string {
  if (durationMs === null) return '—';
  if (durationMs < 1000) return `${String(Math.round(durationMs))} ms`;
  return `${(durationMs / 1000).toFixed(2)} s`;
}

function sameProgram(first: LaunchProgram, second: LaunchProgram): boolean {
  if (first.kind === 'node' && second.kind === 'node') {
    return (
      first.node.executable === second.node.executable &&
      (first.node.nodeOptions ?? []).join('\0') === (second.node.nodeOptions ?? []).join('\0') &&
      first.node.entryPath === second.node.entryPath &&
      first.node.cwdPath === second.node.cwdPath &&
      first.node.args.join('\0') === second.node.args.join('\0')
    );
  }
  if (first.kind === 'npm' && second.kind === 'npm') {
    return first.npm.script === second.npm.script && first.npm.cwdPath === second.npm.cwdPath;
  }
  return false;
}

function sqlOperationFromText(sql: string): InspectionSqlQuery['operation'] {
  const match = /\b(select|insert|update|delete|replace)\b/i.exec(sql);
  const keyword = match?.[1]?.toLowerCase();
  if (keyword === 'select' || keyword === 'insert' || keyword === 'update') return keyword;
  if (keyword === 'delete' || keyword === 'replace') return keyword;
  return 'other';
}

const SQL_OPERATION_LABEL: Record<InspectionSqlQuery['operation'], string> = {
  select: 'SELECT',
  insert: 'INSERT',
  update: 'UPDATE',
  delete: 'DELETE',
  replace: 'REPLACE',
  other: 'SQL',
};

const DIALECT_ENGINE: Record<string, string> = {
  mysql: 'MySQL',
  postgresql: 'PostgreSQL',
  sqlite: 'SQLite',
};

const INSPECTION_MODE_LABEL: Record<InspectionMode, string> = {
  html: 'HTML/CSS',
  frontend: 'FRONTEND',
  backend: 'BACKEND',
  request: 'JSON',
  database: 'BASE DE DATOS',
};

const HANDLER_SOURCE_LABEL: Record<InspectionHandler['source'], string> = {
  listener: 'listener',
  react: 'React',
  vue: 'Vue',
};

interface StaticRequestCandidate {
  method: string;
  path: string;
  url: string;
  source: string;
  detail: string | null;
}

interface ExtractedRequest {
  method: string;
  url: string;
  source: string;
}

interface RuntimeLink {
  framework: 'react' | 'vue' | null;
  render: RuntimeRenderInfo | null;
  renderFile: string | null;
  renderLine: string | null;
  renderSymbol: ComponentSymbol | null;
  functions: RuntimeFunctionInfo[];
  data: RuntimeDataInfo | null;
  entries: RuntimeDataInfo[];
  requestInfo: RuntimeRequestInfo | null;
  request: CapturedRequest | null;
  route: StaticRoute | null;
  database: DatabaseHint | null;
  note: string | null;
}

interface HoverTextProvenance {
  query: string | null;
  matches: JsonTextMatch[];
  request: CapturedRequest | null;
  route: StaticRoute | null;
  database: DatabaseHint | null;
  runtime: RuntimeLink | null;
}

interface ProvenanceInterval {
  start: number;
  end: number;
  kind: ProvenanceTextSegment['kind'];
  label: string;
  confidence: ProvenanceTextSegment['confidence'];
  note: string | null;
  priority: number;
  source: string;
}

function addProvenanceOccurrences(
  intervals: ProvenanceInterval[],
  text: string,
  value: string,
  entry: Omit<ProvenanceInterval, 'start' | 'end'>,
): void {
  if (value === '') return;
  let from = 0;
  while (from <= text.length - value.length) {
    const index = text.indexOf(value, from);
    if (index < 0) break;
    from = index + 1;
    const end = index + value.length;
    if (index > 0 || end < text.length) {
      const before = index > 0 ? text.charAt(index - 1) : '';
      const after = end < text.length ? text.charAt(end) : '';
      const first = value.charAt(0);
      const last = value.charAt(value.length - 1);
      if (/[\p{L}\p{N}_]/u.test(before) && /[\p{L}\p{N}_]/u.test(first)) continue;
      if (/[\p{L}\p{N}_]/u.test(after) && /[\p{L}\p{N}_]/u.test(last)) continue;
    }
    intervals.push({ ...entry, start: index, end });
  }
}

function resolveProvenanceIntervals(
  text: string,
  intervals: ProvenanceInterval[],
  frontendEvidence: boolean,
): ProvenanceInterval[] {
  if (text.trim() === '') return [];
  const boundaries = new Set([0, text.length]);
  for (const interval of intervals) {
    boundaries.add(Math.max(0, Math.min(text.length, interval.start)));
    boundaries.add(Math.max(0, Math.min(text.length, interval.end)));
  }
  const points = [...boundaries].sort((left, right) => left - right);
  const resolved: ProvenanceInterval[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index];
    const end = points[index + 1];
    if (
      start === undefined ||
      end === undefined ||
      end <= start ||
      text.slice(start, end).trim() === ''
    ) {
      continue;
    }
    const covering = intervals.filter((interval) => interval.start <= start && interval.end >= end);
    let chosen: ProvenanceInterval | null = null;
    if (covering.length > 0) {
      const bestPriority = Math.max(...covering.map((interval) => interval.priority));
      const best = covering.filter((interval) => interval.priority === bestPriority);
      const direct = best.filter((interval) => interval.confidence === 'direct');
      const ranked = direct.length > 0 ? direct : best;
      const sources = new Set(ranked.map((interval) => interval.source));
      const kinds = new Set(ranked.map((interval) => interval.kind));
      chosen =
        sources.size > 1 || kinds.size > 1
          ? {
              start,
              end,
              kind: 'unknown',
              label: 'Sin procedencia',
              confidence: 'heuristic',
              note: 'Conflicto de procedencia',
              priority: bestPriority,
              source: 'conflict',
            }
          : { ...(ranked[0] as ProvenanceInterval), start, end };
    } else if (frontendEvidence) {
      chosen = {
        start,
        end,
        kind: 'frontend',
        label: 'Frontend',
        confidence: 'heuristic',
        note: 'Literal renderizado por frontend',
        priority: 0,
        source: 'frontend',
      };
    }
    if (chosen === null) continue;
    const previous = resolved[resolved.length - 1];
    if (
      previous !== undefined &&
      previous.end === start &&
      previous.kind === chosen.kind &&
      previous.confidence === chosen.confidence &&
      previous.label === chosen.label &&
      previous.note === chosen.note
    ) {
      previous.end = end;
    } else {
      resolved.push(chosen);
    }
  }
  return resolved;
}

function provenanceSegmentsFromText(
  rawText: string,
  textNodes: readonly InspectorTextNode[],
  intervals: readonly ProvenanceInterval[],
): ProvenanceTextSegment[] {
  const segments: ProvenanceTextSegment[] = [];
  let offset = 0;
  for (const node of textNodes) {
    if (node.startOffset !== 0 || node.endOffset !== node.text.length) return [];
    const nodeStart = offset;
    const nodeEnd = offset + node.text.length;
    offset = nodeEnd;
    for (const interval of intervals) {
      const start = Math.max(nodeStart, interval.start);
      const end = Math.min(nodeEnd, interval.end);
      if (end <= start) continue;
      const segment: ProvenanceTextSegment = {
        nodeIndex: node.nodeIndex,
        startOffset: start - nodeStart,
        endOffset: end - nodeStart,
        kind: interval.kind,
        label: interval.label,
        confidence: interval.confidence,
        note: interval.note,
      };
      const previous = segments[segments.length - 1];
      if (
        previous !== undefined &&
        previous.nodeIndex === segment.nodeIndex &&
        previous.endOffset === segment.startOffset &&
        previous.kind === segment.kind &&
        previous.confidence === segment.confidence &&
        previous.label === segment.label &&
        previous.note === segment.note
      ) {
        previous.endOffset = segment.endOffset;
      } else {
        segments.push(segment);
      }
    }
  }
  return offset === rawText.length ? segments : [];
}

function provenanceValuesFromJsonBody(body: CapturedBody, requestId: string): ProvenanceValue[] {
  if (body.truncated) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(body.text) as unknown;
  } catch {
    return [];
  }
  const values = new Map<string, ProvenanceValue>();
  const stack: Array<{ value: unknown; path: string }> = [{ value: parsed, path: '$' }];
  const seen = new WeakSet<object>();
  while (stack.length > 0) {
    const entry = stack.pop();
    if (entry === undefined) continue;
    const value = entry.value;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      const text = String(value).trim();
      if (text === '') continue;
      values.set(text, {
        value: text,
        kind: 'json',
        label: 'JSON',
        confidence: 'heuristic',
        requestKey: requestId,
        jsonPath: entry.path,
        note: 'Coincidencia global por contenido',
      });
      continue;
    }
    if (value === null || typeof value !== 'object' || seen.has(value)) continue;
    seen.add(value);
    if (Array.isArray(value)) {
      for (let index = value.length - 1; index >= 0; index -= 1) {
        stack.push({ value: value[index], path: `${entry.path}[${String(index)}]` });
      }
      continue;
    }
    const record = value as Record<string, unknown>;
    for (const key of Object.keys(record).reverse()) {
      const childPath = /^[A-Za-z_$][\w$]*$/.test(key)
        ? `${entry.path}.${key}`
        : `${entry.path}[${JSON.stringify(key)}]`;
      stack.push({ value: record[key], path: childPath });
    }
  }
  return [...values.values()];
}

interface HoverSqlEntry {
  query: InspectionSqlQuery;
  file: string;
  correlation: InspectionCorrelation | null;
  driver: string | null;
  count: number;
}

function shortFunctionSource(url: string): string {
  if (url === '') return '(inline)';
  const clean = url.replace(/^https?:\/\/[^/]+/i, '');
  return clean.length > 90 ? `…${clean.slice(-90)}` : clean;
}

const RUNTIME_SOURCE_DIRS = [
  'frontend',
  'client',
  'web',
  'app',
  'ui',
  'renderer',
  'desktop',
  'apps/frontend',
  'apps/client',
  'apps/web',
  'apps/app',
  'packages/frontend',
  'packages/client',
  'packages/web',
  'packages/ui',
  'packages/app',
];

function runtimeSourcePrefixes(): string[] {
  const prefixes: string[] = ['', 'src/'];
  for (const dir of RUNTIME_SOURCE_DIRS) {
    prefixes.push(`${dir}/`, `${dir}/src/`);
  }
  return prefixes;
}

function jsonMatchNote(match: JsonTextMatch): string {
  const notes: string[] = [];
  if (match.basis === 'data') notes.push('por datos');
  if (match.approximate && match.basis !== 'data') notes.push('aprox.');
  if (match.partial && match.basis !== 'data') notes.push('parcial');
  if (match.bodyTruncated) notes.push('cuerpo recortado');
  return notes.length === 0 ? '' : ` (${notes.join(', ')})`;
}

function displayNumbers(value: string): number[] {
  const cleaned = value.replace(/[^\d.,-]/g, '');
  if (cleaned === '' || !/\d/.test(cleaned)) return [];
  const variants = new Set<string>([
    cleaned.replace(/,/g, ''),
    cleaned.replace(/\./g, '').replace(/,/g, '.'),
    cleaned.replace(/[.,]/g, ''),
  ]);
  const result: number[] = [];
  for (const variant of variants) {
    const number = Number(variant);
    if (Number.isFinite(number)) result.push(number);
  }
  return result;
}

function formatClock(at: number): string {
  const date = new Date(at);
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function observedStatusLabel(request: CapturedRequest): string {
  const status = requestStatusView({
    statusCode: request.statusCode,
    outcome: request.outcome,
  });
  const duration =
    request.durationMs !== null ? ` · ${String(Math.round(request.durationMs))} ms` : '';
  return `${formatClock(request.wallStartedAt)} · ${status.code} ${status.reason}${duration}`;
}

function runtimeRequestLabel(link: RuntimeLink): { value: string; tone: HoverTipTone } | null {
  const info = link.requestInfo;
  if (info === null) return null;
  if (link.request !== null) {
    return {
      value: `${info.method} ${info.path} · ${observedStatusLabel(link.request)}`,
      tone: 'ok',
    };
  }
  const status = info.status === null ? 'sin estado' : `HTTP ${String(info.status)}`;
  return { value: `${info.method} ${info.path} · ${status} · fuera del búfer`, tone: 'warn' };
}

function jsonParentCode(match: JsonTextMatch, request: CapturedRequest | null): HoverTipCode {
  const parentLines = match.parent.split('\n');
  return {
    file: `${match.origin === 'response' ? 'respuesta' : 'enviado'} JSON${
      request !== null ? ` · ${request.method} ${request.path}` : ''
    }`,
    range: `${match.parentPath}${match.parentTruncated ? ' · recortado' : ''}`,
    path: null,
    endLine: null,
    lines: parentLines.map((text, index) => ({ line: index + 1, text })),
  };
}

const URL_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

// Solo se ofrece salto a la línea cuando normalizeCodeLocation puede resolver el archivo
// contra la raíz del workspace; si no, el clic sería un botón muerto.
function hoverCodePath(file: string): string | null {
  const trimmed = file.trim();
  if (trimmed === '') return null;
  if (!URL_SCHEME.test(trimmed)) return trimmed;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol === 'file:') return trimmed;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  return LOOPBACK_HOSTS.has(url.hostname) ? trimmed : null;
}

function toHoverCode(block: InspectionCodeBlock | null): HoverTipCode | null {
  if (block === null || block.lines.length === 0) return null;
  const range =
    block.startLine === block.endLine
      ? `línea ${String(block.startLine)}`
      : `líneas ${String(block.startLine)}–${String(block.endLine)}`;
  return {
    file: block.file,
    range: block.truncated ? `${range} · recortado` : range,
    path: hoverCodePath(block.file),
    endLine: block.endLine,
    lines: block.lines.map((line) => ({ line: line.line, text: line.text })),
  };
}

function looksLikeRequestUrl(value: string): boolean {
  if (value.length === 0 || value.length > 300 || value.includes('${')) return false;
  if (/^(?:#|javascript:|mailto:|tel:|data:|blob:)/i.test(value)) return false;
  return /^(?:https?:\/\/|\/)/i.test(value);
}

function extractRequestsFromCode(code: string): ExtractedRequest[] {
  const text = code;
  const results: ExtractedRequest[] = [];
  const add = (method: string, url: string, source: string): void => {
    const normalizedMethod = method.trim().toUpperCase().slice(0, 10);
    const normalizedUrl = url.trim();
    if (!/^[A-Z]+$/.test(normalizedMethod) || !looksLikeRequestUrl(normalizedUrl)) return;
    if (results.some((entry) => entry.method === normalizedMethod && entry.url === normalizedUrl)) {
      return;
    }
    results.push({ method: normalizedMethod, url: normalizedUrl, source });
  };

  for (const match of text.matchAll(/\bfetch\s*\(\s*(['"`])([^'"`\n]{1,300})\1/g)) {
    const url = match[2];
    if (url === undefined) continue;
    const offset = (match.index ?? 0) + match[0].length;
    const tail = text.slice(offset, offset + 320);
    const method = /\bmethod\s*:\s*(['"`])([A-Za-z]{1,10})\1/.exec(tail);
    add(method?.[2] ?? 'GET', url, 'fetch');
  }
  for (const match of text.matchAll(
    /\b([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\.\s*(get|post|put|patch|delete|head|options)\s*\(\s*(['"`])([^'"`\n]{1,300})\3/gi,
  )) {
    const object = match[1];
    const method = match[2];
    const url = match[4];
    if (object === undefined || method === undefined || url === undefined) continue;
    add(method, url, object);
  }
  for (const match of text.matchAll(/\baxios\s*\(\s*\{/g)) {
    const offset = match.index ?? 0;
    const scope = text.slice(offset, offset + 500);
    const url = /\burl\s*:\s*(['"`])([^'"`\n]{1,300})\1/.exec(scope);
    if (url === null || url[2] === undefined) continue;
    const method = /\bmethod\s*:\s*(['"`])([A-Za-z]{1,10})\1/.exec(scope);
    add(method?.[2] ?? 'GET', url[2], 'axios');
  }
  for (const match of text.matchAll(
    /\.open\s*\(\s*(['"`])([A-Za-z]{1,10})\1\s*,\s*(['"`])([^'"`\n]{1,300})\3/g,
  )) {
    const method = match[2];
    const url = match[4];
    if (method === undefined || url === undefined) continue;
    add(method, url, 'XMLHttpRequest');
  }
  return results;
}

function describeElement(element: InspectionElement): string | null {
  const parts: string[] = [];
  if (element.role !== null) parts.push(`role=${element.role}`);
  if (element.ariaLabel !== null) parts.push(`aria-label=${element.ariaLabel}`);
  if (element.inputType !== null) parts.push(`input[type=${element.inputType}]`);
  return parts.length === 0 ? null : parts.join(' · ');
}

interface ActivityInput {
  category: ActivityCategory;
  tone?: ActivityTone;
  title: string;
  detail?: string | null;
  method?: string | null;
  path?: string | null;
  file?: string | null;
  line?: number | null;
}

interface RelativeFrame {
  file: string;
  line: number;
  column: number;
}

const OFF_RUNTIME: InspectionRuntime = { status: 'off', port: null, message: null };

export class BrowserController {
  private window: BrowserWindow | null = null;
  private chromeWindow: BrowserWindow | null = null;
  private chromeView: WebContentsView | null = null;
  private readonly chromeReady = new Set<WebContents>();
  private view: WebContentsView | null = null;
  private buffer: RequestBuffer | null = null;
  private state: BrowserState;
  private bounds: BrowserBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
  private mapBounds: BrowserBounds = { x: 0, y: 0, width: 0, height: 0, visible: false };
  private mapEmbeddedHidden = true;
  private theme: UiTheme = 'dark';
  private preferences: ShellPreferences = structuredClone(DEFAULT_SHELL_STATE.preferences);
  private readonly pending = new Map<string, PendingRequest>();
  private readonly redirects = new Map<string, number>();
  private readonly dirty = new Set<string>();
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionHardened = false;
  private inspector: ClickInspector | null = null;
  private inspectionEnabled = true;
  private hoverTipPinned = false;
  private hoverTipFrozen = false;
  private pendingMapCloseAction: 'disconnect' | 'quit' | 'window-close' | 'inspector-close' | null =
    null;
  private pendingCloseCompletion: (() => void) | null = null;
  private readonly ctrlPressedAt = new Map<WebContents, number>();
  private shiftHeld = false;
  private readonly shiftTracked = new WeakSet<WebContents>();
  private inspectionMode: InspectionMode = 'html';
  private inspectionSession: InspectionSession | null = null;
  private inspectionSequence = 0;
  private hoverSequence = 0;
  private hoverPending: InspectorHoverSignal | null = null;
  private hoverResolving = false;
  private readonly hoverProvenanceCache = new Map<
    string,
    { at: number; value: HoverTextProvenance }
  >();
  private readonly provenanceValues = new Map<string, ProvenanceValue>();
  private readonly jsonProvenanceValues = new Map<string, ProvenanceValue>();
  private readonly jsonProvenanceCache = new WeakMap<CapturedBody, ProvenanceValue[]>();
  private jsonProvenanceDirty = true;
  private hoverResolutionCache: {
    key: string;
    mode: InspectionMode;
    rawText: string | undefined;
    at: number;
    value: HoverResolution;
  } | null = null;
  private readonly hoverBackendCodeCache = new Map<string, { at: number; value: BackendSource }>();
  private readonly runtimeFileCache = new Map<string, string | null>();
  private readonly symbols = new WorkspaceSymbols(() => this.options.getWorkspaceRoot());
  private readonly runtimeSourceCache = new Map<
    string,
    { at: number; value: { file: string | null; line: string | null; snippet: string | null } }
  >();
  private cdpClockOffsetMs: number | null = null;
  private panelView: WebContentsView | null = null;
  private mapDirtyPaths: string[] = [];
  private panelDirtyPaths: string[] = [];
  private panelCodeAction: ((ok: boolean) => void) | null = null;
  private inspectorWindow: BrowserWindow | null = null;
  private inspectorWindowReattaching = false;
  private inspectorWidth = DEFAULT_SHELL_STATE.tools.inspector.width;
  private readonly inspectWindow: UnifiedWindow;
  private panelRuntime: InspectionRuntime = { ...OFF_RUNTIME };
  private observationDocument = 0;
  private runtime: NodeInspector | null = null;
  private launchError: string | null = null;
  private frontendLauncher: AppLauncher | null = null;
  private backendLauncher: AppLauncher | null = null;
  private readonly panel: InspectionPanel;
  private readonly routes: BackendRouteIndex;
  private activity: ActivityEvent[] = [];
  private pendingActivity: ActivityEvent[] = [];
  private activitySequence = 0;
  private consoleEntries: ConsoleEntry[] = [];
  private pendingConsole: ConsoleEntry[] = [];
  private consoleSequence = 0;
  private lastRuntimeStatus: string | null = null;
  private readonly runtimeSqlActivitySeen = new Set<string>();
  private readonly flowLedger = new FlowLedger();
  private readonly runtimeSql = new Map<string, FlowRuntimeSql>();
  private sqlCaptureInfo: FlowSqlCaptureState | null = null;
  private sqlExecutions = 0;
  private sqlSampled = 0;
  private sqlLastAt: number | null = null;
  private readonly sqlAnalysisCache = new Map<string, ReturnType<typeof analyzeSql>>();
  private readonly runtimeJsonActivitySeen = new Set<string>();
  private jsonRuntimeSequence = 0;
  private readonly runtimeJson = new Map<string, FlowJsonMovement>();
  private jsonPushPending = false;
  private requestPushPending = false;
  private dataPushTimer: ReturnType<typeof setTimeout> | null = null;
  private jsonCaptureInfo: FlowJsonCaptureState | null = null;
  private jsonMovements = 0;
  private jsonBodies = 0;
  private jsonLastAt: number | null = null;
  private readonly flowInteractions = new InteractionLedger();
  private readonly runtimeLinks = new RuntimeLinkLedger();
  private readonly runtimeHandlers = new RuntimeHandlerLedger();
  private readonly autoResolved = new Set<string>();
  private autoResolveTimer: ReturnType<typeof setTimeout> | null = null;
  private autoResolveRunning = false;
  private autoResolveWanted = false;
  private autoResolveGeneration = 0;
  private inventory: PageControl[] = [];
  private inventoryKey = '';
  private inventoryTimer: ReturnType<typeof setTimeout> | null = null;
  private inventoryRunning = false;
  private flowState: FlowMapState = { open: false, building: false, error: null, snapshot: null };
  private inspectOpen = false;
  private flowRevision = 0;
  private flowDirty = false;
  private flowTimer: ReturnType<typeof setTimeout> | null = null;
  private flowBuilding = false;
  private flowGeneration = 0;
  private readonly nodeWeights = new NodeWeightMeter();
  private frontendFramework: string | null = null;
  private frontendFrameworkUrl: string | null = null;
  private frontendDetection: Promise<string | null> | null = null;
  private frontendDetectionUrl: string | null = null;
  private readonly security: SecurityScanner;
  private securityGeneration = 0;
  private securityScans = 0;
  private debuggerEnabled = false;
  private debuggerGate: Promise<void> = Promise.resolve();
  private readonly firstPartyUrls = new Map<string, boolean>();

  constructor(
    private readonly getWindow: () => BrowserWindow | null,
    private readonly log: Logger,
    private readonly options: BrowserControllerOptions,
  ) {
    this.state = idleState();
    this.panel = new InspectionPanel(options.panelPreloadPath, log);
    this.inspectWindow = new UnifiedWindow(
      options.unifiedPreloadPath,
      log,
      () => {
        this.handleInspectWindowClosed();
        this.options.onMapClosed?.();
      },
      () => this.options.onMapClosed?.(),
    );
    this.routes = new BackendRouteIndex(() => this.options.getWorkspaceRoot(), log);
    this.security = new SecurityScanner(log, (url) => this.isWorkspaceUrl(url));
  }

  getState(): BrowserState {
    this.syncCount();
    return { ...this.state };
  }

  getSnapshot(): BrowserSnapshot {
    this.syncCount();
    return {
      state: { ...this.state },
      requests: this.buffer?.all() ?? [],
      activity: [...this.activity],
      consoleEntries: [...this.consoleEntries],
      security: this.security.current(),
    };
  }

  async scanSecurity(): Promise<SecurityScanReport> {
    if (!this.inspectionEnabled) {
      return {
        ...emptySecurityReport(),
        status: 'error',
        error: 'Activa la inspección para analizar el HTML, CSS y JavaScript de la página.',
      };
    }
    const view = this.view;
    if (
      view === null ||
      view.webContents.isDestroyed() ||
      !view.webContents.debugger.isAttached()
    ) {
      return this.security.current();
    }
    const generation = ++this.securityGeneration;
    const target = view.webContents.debugger;
    this.securityScans += 1;
    if (!this.debuggerEnabled) {
      try {
        await this.setDebuggerEnabled(true);
        // Deja que Chromium reenvíe Debugger.scriptParsed de los scripts ya cargados.
        await new Promise((resolve) => setTimeout(resolve, 0));
      } catch {
        // Sin Debugger se analiza el HTML, CSS y las peticiones; los scripts quedan fuera.
      }
    }
    let report: SecurityScanReport;
    try {
      if (generation !== this.securityGeneration || view !== this.view || !this.inspectionEnabled) {
        return this.security.current();
      }
      this.send({
        type: 'security',
        report: { ...this.security.current(), status: 'scanning', error: null },
      });
      report = await this.security.scan({
        target,
        config: this.state.config,
        pageUrl: maskUrl(view.webContents.getURL()),
        requests: this.buffer?.all() ?? [],
      });
    } finally {
      this.securityScans -= 1;
      if (this.securityScans === 0 && !this.inspectionEnabled) {
        await this.setDebuggerEnabled(false).catch(() => undefined);
      }
    }
    if (this.view !== view) return this.security.current();
    if (generation !== this.securityGeneration) return this.security.current();
    this.send({ type: 'security', report });
    return report;
  }

  private checkConnection(config: BrowserConfig): void {
    if (this.state.config !== config) {
      throw new BdtError(ERROR_CODES.BROWSER_CONNECT_FAILED, 'Se canceló la conexión anterior.');
    }
    if (this.launchError !== null) throw new Error(this.launchError);
  }

  async configure(request: BrowserTargetsRequest): Promise<BrowserSnapshot> {
    const config = parseBrowserTargets(request);
    const frontendProgram = this.prepareLaunch('frontend', config.frontendLaunch);
    const backendProgram = this.prepareLaunch('backend', config.backendLaunch);
    const window = this.getWindow();
    if (window === null || window.isDestroyed()) {
      throw new BdtError(ERROR_CODES.INTERNAL, 'La ventana principal no está disponible.');
    }

    if (!this.teardownConnection()) {
      throw new BdtError(
        ERROR_CODES.FILE_CONFLICT,
        'Guarda o descarta los cambios del mapa antes de conectar otra aplicación.',
      );
    }
    this.window = window;
    this.state = {
      ...idleState(config, this.inspectionEnabled),
      loading: true,
    };
    this.buffer = new RequestBuffer({
      frontendOrigin: config.frontend.origin,
      backendOrigin: config.backend.origin,
    });
    this.panelRuntime = { ...OFF_RUNTIME };

    const sharedProgram =
      frontendProgram !== null &&
      backendProgram !== null &&
      sameProgram(frontendProgram, backendProgram);
    try {
      if (backendProgram !== null && !sharedProgram) {
        const running = await isUrlReachable(config.backend.url);
        this.checkConnection(config);
        if (running) {
          this.recordActivity({
            category: 'backend',
            title: 'El backend ya estaba en marcha',
            detail: `No se lanzó el proceso detectado (${maskUrl(config.backend.url)}).`,
          });
        } else {
          config.backendLaunch = await this.launchBackend(config, backendProgram);
          this.checkConnection(config);
        }
      }
      if (frontendProgram !== null) {
        const running = await isUrlReachable(config.frontend.url);
        this.checkConnection(config);
        if (running) {
          this.recordActivity({
            category: 'frontend',
            title: 'El frontend ya estaba en marcha',
            detail: `No se lanzó el proceso detectado (${maskUrl(config.frontend.url)}).`,
          });
        } else {
          config.frontendLaunch = await this.launchFrontend(config, frontendProgram);
          this.checkConnection(config);
          if (sharedProgram && config.frontendLaunch !== null && config.backendLaunch !== null) {
            config.backendLaunch = { ...config.backendLaunch, pid: config.frontendLaunch.pid };
          }
        }
      }
    } catch (error) {
      if (this.state.config !== config) this.checkConnection(config);
      const message = this.launchError ??
        (error instanceof Error ? error.message : 'No se pudo arrancar el proyecto.');
      if (this.teardownConnection()) {
        this.state = { ...idleState(config, this.inspectionEnabled), error: message };
        this.emitState();
      }
      throw new BdtError(ERROR_CODES.BROWSER_CONNECT_FAILED, message, { cause: error });
    }

    if (config.nodeInspectorPort !== null) {
      this.runtime = new NodeInspector({
        getRootPath: () => this.options.getWorkspaceRoot(),
        onRuntime: (runtime) => {
          this.onRuntimeChanged(runtime);
        },
        onExecution: (execution) => {
          this.onNodeExecution(execution);
        },
        onSqlExecuted: (observation) => {
          this.onSqlObserved(observation);
        },
        onSqlCaptured: (execution) => {
          this.onSqlCaptured(execution);
        },
        onSqlCapture: (info) => {
          this.onSqlCaptureChanged(info);
        },
        onJsonCaptured: (execution) => {
          this.onJsonCaptured(execution);
        },
        onJsonCapture: (info) => {
          this.onJsonCaptureChanged(info);
        },
        log: this.log,
      });
    }

    const hostWindow = config.mode === 'window' ? this.createChromeWindow() : window;
    if (config.mode === 'embedded') this.createChromeView(hostWindow);
    this.inspectorWidth = this.shellInspectorState().width;
    this.trackShift(window.webContents, true);
    this.trackShift(hostWindow.webContents, true);
    const view = new WebContentsView({
      webPreferences: {
        partition: PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    view.setBackgroundColor('#ffffff');
    view.setVisible(config.mode === 'embedded' ? false : true);
    this.view = view;
    hostWindow.contentView.addChildView(view);

    const panelView = this.panel.create();
    panelView.setBackgroundColor(this.theme === 'dark' ? '#0e1116' : '#eff4fc');
    this.panelView = panelView;
    this.trackShift(panelView.webContents, true);
    hostWindow.contentView.addChildView(panelView);
    this.updatePanel(null);
    if (this.shellInspectorState().detached) this.detachInspector();
    else this.setInspectorVisible(!this.shellInspectorState().hidden);

    if (config.mode === 'embedded') {
      this.applyBounds();
    } else {
      this.layoutChrome();
    }
    this.hardenView(view);
    this.wireView(view);
    this.trackShift(view.webContents);

    try {
      await view.webContents.loadURL('about:blank');
      this.checkConnection(config);
      await this.attachCapture(view);
      this.checkConnection(config);
      await this.installInspector(view);
      this.checkConnection(config);
    } catch (error) {
      if (this.state.config !== config) this.checkConnection(config);
      const message = this.launchError ?? 'No se pudo activar la captura de red en la página.';
      if (this.teardownConnection()) {
        this.state = {
          ...idleState(config, this.inspectionEnabled),
          error: message,
        };
        this.emitState();
      }
      this.log.error('Fallo al adjuntar el depurador CDP', {
        message: error instanceof Error ? error.message : String(error),
      });
      throw new BdtError(ERROR_CODES.BROWSER_CONNECT_FAILED, message);
    }

    this.state = { ...this.state, connected: true, captureActive: true, loading: true };
    this.emitState();

    if (this.inspectionEnabled) this.refreshInspectorRoutes();

    void view.webContents.loadURL(config.frontend.url).catch((error: unknown) => {
      if (this.view !== view) return;
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('ERR_ABORTED')) return;
      this.log.warn('No se pudo cargar el frontend', { url: maskUrl(config.frontend.url) });
      this.state = {
        ...this.state,
        loading: false,
        error: this.state.error ?? 'No se pudo cargar la página del frontend. Comprueba la URL y el puerto.',
      };
      this.emitState();
    });

    if (this.inspectionEnabled) {
      this.connectRuntimeIfEnabled();
    } else {
      this.runtime?.disconnect();
    }
    return this.getSnapshot();
  }

  private prepareLaunch(
    role: 'frontend' | 'backend',
    launch: BrowserConfig['frontendLaunch'],
  ): LaunchProgram | null {
    if (launch === null) {
      return null;
    }
    const root = this.options.getWorkspaceRoot();
    if (root === null) {
      throw new BdtError(
        ERROR_CODES.WORKSPACE_NONE,
        `Abre la carpeta del proyecto para arrancar el ${role}.`,
      );
    }
    return parseAppLaunch(launch.command, launch.cwd, root, role);
  }

  private async launchBackend(
    config: BrowserConfig,
    program: LaunchProgram,
  ): Promise<NonNullable<BrowserConfig['backendLaunch']>> {
    const base = config.backendLaunch;
    if (base === null) {
      throw new BdtError(ERROR_CODES.INTERNAL, 'No hay comando de backend que lanzar.');
    }
    const wantsInspector = program.kind === 'node';
    let inspectorPort: number | null = null;
    if (wantsInspector) {
      inspectorPort = config.nodeInspectorPort ?? (await findFreeLoopbackPort());
      this.checkConnection(config);
      config.nodeInspectorPort = inspectorPort;
    }
    const launcher = new AppLauncher(this.log);
    this.backendLauncher = launcher;
    const info = await launcher.start(program, {
      label: 'backend',
      port: config.backend.port,
      inspectorPort,
      readyUrl: config.backend.url,
      onUnexpectedExit: (code) => {
        this.onLaunchedExit('backend', launcher, code);
      },
      onOutput: (stream, line) => {
        this.recordConsole({
          source: 'backend',
          level: processConsoleLevel(stream, line),
          text: line,
        });
      },
    });
    if (wantsInspector) {
      this.panelRuntime = {
        status: 'connecting',
        port: inspectorPort,
        message: `Backend lanzado por la app (PID ${String(info.pid)}). Conectando al inspector de Node…`,
      };
      this.recordActivity({
        category: 'backend',
        title: 'Backend lanzado por la app',
        detail: `PID ${String(info.pid)} · inspector en 127.0.0.1:${String(info.inspectorPort ?? 0)}`,
      });
    } else {
      this.recordActivity({
        category: 'backend',
        title: 'Backend lanzado por la app',
        detail: `PID ${String(info.pid)} · script npm (sin inspector de Node)`,
      });
    }
    return { ...base, pid: info.pid, inspectorPort };
  }

  private async launchFrontend(
    config: BrowserConfig,
    program: LaunchProgram,
  ): Promise<NonNullable<BrowserConfig['frontendLaunch']>> {
    const base = config.frontendLaunch;
    if (base === null) {
      throw new BdtError(ERROR_CODES.INTERNAL, 'No hay comando de frontend que lanzar.');
    }
    const launcher = new AppLauncher(this.log);
    this.frontendLauncher = launcher;
    const info = await launcher.start(program, {
      label: 'frontend',
      port: config.frontend.port,
      inspectorPort: null,
      readyUrl: config.frontend.url,
      onUnexpectedExit: (code) => {
        this.onLaunchedExit('frontend', launcher, code);
      },
      onOutput: (stream, line) => {
        this.recordConsole({
          source: 'frontend',
          level: processConsoleLevel(stream, line),
          text: line,
        });
      },
    });
    this.recordActivity({
      category: 'frontend',
      title: 'Frontend lanzado por la app',
      detail: `PID ${String(info.pid)} · ${maskUrl(config.frontend.url)}`,
    });
    return { ...base, pid: info.pid };
  }

  private onLaunchedExit(
    role: 'frontend' | 'backend',
    launcher: AppLauncher,
    code: number | null,
  ): void {
    const current = role === 'frontend' ? this.frontendLauncher : this.backendLauncher;
    if (current !== launcher) return;
    const label = role === 'frontend' ? 'El frontend lanzado' : 'El backend lanzado';
    const detail =
      code === null ? 'se detuvo de forma inesperada' : `terminó con código ${String(code)}`;
    const reason = launcher.exitDetail();
    const message = `${label} ${detail}.${reason === '' ? '' : ' ' + reason}`;
    if (!this.state.connected && this.launchError === null) {
      this.launchError = message;
      if (role === 'backend') this.frontendLauncher?.stop();
    }
    this.log.warn(`${label} se detuvo`, { code });
    this.recordActivity({
      category: role,
      tone: 'error',
      title: `${label} se detuvo`,
      detail: message,
    });
    this.state = { ...this.state, error: message };
    this.emitState();
  }

  disconnect(): BrowserState {
    if (!this.teardownConnection()) return { ...this.state };
    this.state = idleState(null, this.inspectionEnabled);
    this.emitState();
    return { ...this.state };
  }

  requestQuit(onQuit: () => void): boolean {
    return this.requestClose('quit', onQuit);
  }

  requestWindowClose(onClosed: () => void): boolean {
    return this.requestClose('window-close', onClosed);
  }

  private requestClose(action: 'quit' | 'window-close', onClosed: () => void): boolean {
    return this.requestCodeClose(action, onClosed, true);
  }

  private requestCodeClose(
    action: 'quit' | 'window-close' | 'inspector-close',
    onClosed: () => void,
    includeMap: boolean,
  ): boolean {
    if (this.pendingMapCloseAction !== null) return false;
    this.pendingMapCloseAction = action;
    this.pendingCloseCompletion = onClosed;
    if (includeMap && this.mapDirtyPaths.length > 0 && this.inspectWindow.close()) return false;
    if (this.panelDirtyPaths.length > 0) {
      this.sendPanelCloseBlocked();
      return false;
    }
    if (includeMap) this.inspectWindow.close();
    this.pendingMapCloseAction = null;
    this.pendingCloseCompletion = null;
    return true;
  }

  resolveMapClose(decision: 'save' | 'discard' | 'cancel'): void {
    if (decision === 'cancel') {
      this.pendingMapCloseAction = null;
      this.pendingCloseCompletion = null;
      return;
    }
    const action = this.pendingMapCloseAction;
    if (action === null) return;
    const finish = (async (): Promise<void> => {
      if (action !== 'inspector-close') {
        if (decision === 'discard') await this.options.mapTools.discardAllCode();
        else await this.options.mapTools.saveAllCode();
      }
      const panelSaved = await this.resolvePanelCodeAction(decision);
      if (!panelSaved) {
        throw new BdtError(
          ERROR_CODES.FILE_CONFLICT,
          'No se pudieron guardar todos los archivos del inspector.',
        );
      }
    })();
    void finish.then(
      () => {
        if (this.pendingMapCloseAction !== action) return;
        if (action === 'disconnect') {
          this.disconnect();
          return;
        }
        const onClosed = this.pendingCloseCompletion;
        if (action === 'inspector-close') {
          this.pendingMapCloseAction = null;
          this.pendingCloseCompletion = null;
          onClosed?.();
          return;
        }
        this.pendingMapCloseAction = null;
        this.pendingCloseCompletion = null;
        this.disconnect();
        onClosed?.();
      },
      () => undefined,
    );
  }

  reload(): void {
    const view = this.view;
    if (view === null) {
      throw new BdtError(ERROR_CODES.BROWSER_NOT_CONFIGURED, 'No hay una página conectada.');
    }
    this.dismissCard();
    this.state = { ...this.state, error: null };
    this.recordActivity({
      category: 'frontend',
      title: 'Recarga solicitada',
      detail: this.state.currentUrl,
    });
    this.emitState();
    view.webContents.reload();
  }

  clearRequests(): BrowserState {
    if (this.buffer === null) {
      throw new BdtError(ERROR_CODES.BROWSER_NOT_CONFIGURED, 'No hay una página conectada.');
    }
    this.dismissCard();
    this.buffer.clear();
    this.pending.clear();
    this.redirects.clear();
    this.dirty.clear();
    this.state = { ...this.state, requestCount: 0 };
    this.send({ type: 'requests-cleared' });
    this.clearActivity();
    this.flowLedger.clear();
    this.runtimeSql.clear();
    this.sqlExecutions = 0;
    this.sqlSampled = 0;
    this.sqlLastAt = null;
    this.runtimeJson.clear();
    this.jsonMovements = 0;
    this.jsonBodies = 0;
    this.jsonLastAt = null;
    this.flowInteractions.clear();
    this.runtimeLinks.clear();
    this.runtimeHandlers.clear();
    this.clearProvenanceValues();
    this.resetAutoResolve();
    this.markFlowDirty();
    this.scheduleDataPush('both');
    this.scheduleAutoResolve();
    this.emitState();
    return { ...this.state };
  }

  setBounds(bounds: BrowserBounds): void {
    this.bounds = bounds;
    if (this.state.config?.mode === 'embedded') {
      this.applyBounds();
    }
  }

  setMapBounds(bounds: BrowserBounds): void {
    const parsed = BROWSER_BOUNDS_SCHEMA.safeParse(bounds);
    if (!parsed.success) {
      throw new BdtError(ERROR_CODES.IPC_INVALID_PAYLOAD, 'Los límites del mapa no son válidos.');
    }
    this.mapBounds = { ...parsed.data };
    if (!this.inspectOpen || this.mapEmbeddedHidden || this.inspectWindow.isDetached()) return;
    const window = this.window ?? this.getWindow();
    if (window === null || window.isDestroyed()) return;
    this.inspectWindow.attach(window, this.mapBounds);
    this.inspectWindow.setVisible(this.mapBounds.visible);
  }

  setPreferences(preferences: ShellPreferences): void {
    const activationChanged =
      this.preferences.provenanceActivation !== preferences.provenanceActivation;
    this.preferences = { ...preferences };
    this.theme = preferences.theme;
    this.hoverTipPinned = preferences.provenanceActivation === 'always';
    this.inspector?.setHoverTipPinned(this.hoverTipPinned);
    const chromeWindow = this.chromeWindow;
    if (chromeWindow !== null && !chromeWindow.isDestroyed()) {
      chromeWindow.setBackgroundColor(preferences.theme === 'dark' ? '#0e1116' : '#eff4fc');
      applyWindowControlsOverlay(chromeWindow, preferences.theme);
    }
    if (this.chromeView !== null && !this.chromeView.webContents.isDestroyed()) {
      this.chromeView.setBackgroundColor(preferences.theme === 'dark' ? '#0e1116' : '#eff4fc');
    }
    for (const contents of this.chromeReady) {
      if (!contents.isDestroyed())
        contents.send(BROWSER_CHROME_CHANNELS.preferences, this.preferences);
    }
    const inspectorWindow = this.inspectorWindow;
    if (inspectorWindow !== null && !inspectorWindow.isDestroyed()) {
      inspectorWindow.setBackgroundColor(preferences.theme === 'dark' ? '#0e1116' : '#eff4fc');
      applyWindowControlsOverlay(inspectorWindow, preferences.theme);
    }
    const panelView = this.panelView;
    if (panelView !== null && !panelView.webContents.isDestroyed()) {
      panelView.setBackgroundColor(preferences.theme === 'dark' ? '#0e1116' : '#eff4fc');
    }
    this.panel.setPreferences(this.preferences);
    this.inspectWindow.setPreferences(this.preferences);
    if (activationChanged && preferences.provenanceActivation === 'always') {
      this.jsonProvenanceDirty = true;
    }
    this.syncProvenanceView();
    if (
      activationChanged &&
      preferences.provenanceActivation === 'always' &&
      this.inspectionEnabled
    ) {
      this.hoverResolutionCache = null;
      this.inspector?.refreshHover();
    }
    this.sendChromeState();
  }

  private syncProvenanceView(): void {
    this.inspector?.setProvenanceView({
      activation: this.preferences.provenanceActivation,
      overlay: this.preferences.provenanceOverlay,
      theme: this.preferences.theme,
      shiftHeld: this.shiftHeld,
      enabled: this.inspectionEnabled,
    });
    const values =
      this.inspectionEnabled &&
      (this.preferences.provenanceActivation === 'always' || this.shiftHeld)
        ? this.globalJsonProvenanceValues()
        : [];
    this.inspector?.setProvenanceValues([...values, ...this.provenanceValues.values()]);
  }

  private globalJsonProvenanceValues(): ProvenanceValue[] {
    if (!this.jsonProvenanceDirty) return [...this.jsonProvenanceValues.values()];
    this.jsonProvenanceValues.clear();
    for (const request of this.buffer?.all() ?? []) {
      const body = request.responseBody;
      if (body === null) continue;
      let values = this.jsonProvenanceCache.get(body);
      if (values === undefined) {
        values = provenanceValuesFromJsonBody(body, request.id);
        this.jsonProvenanceCache.set(body, values);
      }
      for (const value of values) {
        if (!this.jsonProvenanceValues.has(value.value)) {
          this.jsonProvenanceValues.set(value.value, value);
        }
      }
    }
    this.jsonProvenanceDirty = false;
    return [...this.jsonProvenanceValues.values()];
  }

  private connectRuntimeIfEnabled(): void {
    if (!this.inspectionEnabled) return;
    const port = this.state.config?.nodeInspectorPort ?? null;
    if (port === null || this.runtime === null) return;
    const status = this.runtime.getRuntime().status;
    if (status === 'connected' || status === 'connecting') return;
    void this.runtime.connect(port);
  }

  private codeInspector(): ClickInspector {
    if (!this.state.connected || !this.state.inspectionEnabled || this.inspector === null) {
      throw new BdtError(
        ERROR_CODES.BROWSER_NOT_CONFIGURED,
        'Conecta la página y activa la inspección para usar la vista Código.',
      );
    }
    return this.inspector;
  }

  async inspectionCodeTree(nodeId?: number): Promise<InspectionCodeTreeResult> {
    return this.codeInspector().codeTree(nodeId);
  }

  getInspectionObservation() {
    return {
      document: this.observationDocument,
      card: this.inspectionSession?.card ?? null,
      runtime: this.panelRuntime.status,
    };
  }

  async interactWithInspectedPage(action: 'click' | 'fill', nodeId: number, text?: string) {
    await this.codeInspector().interact(action, nodeId, text);
  }

  async inspectionCodeDetail(nodeId: number): Promise<InspectionCodeDetail> {
    return this.codeInspector().codeDetail(nodeId);
  }

  async inspectionCodeSelect(nodeId: number): Promise<InspectionCard> {
    const inspector = this.codeInspector();
    const selection = await inspector.inspectCodeNode(nodeId);
    await this.openInspection(selection.signal, selection.resolution, 'code');
    const card = this.inspectionSession?.card;
    if (card === undefined) throw new Error('No se pudo abrir la evidencia del nodo.');
    return card;
  }

  async inspectionCodeCommand(command: InspectionCodeCommand): Promise<void> {
    await this.codeInspector().codeCommand(command);
    if (
      command.action !== 'highlight' &&
      command.action !== 'clear-highlight' &&
      command.action !== 'scroll'
    ) {
      this.markFlowDirty();
    }
  }

  setInspection(enabled: boolean): BrowserState {
    this.inspectionEnabled = enabled;
    this.state = { ...this.state, inspectionEnabled: enabled };
    this.inspector?.setEnabled(enabled);
    if (enabled) {
      this.jsonProvenanceDirty = true;
      if (this.state.connected) this.refreshInspectorRoutes();
    }
    this.syncProvenanceView();
    void this.setDebuggerEnabled(enabled).catch(() => undefined);
    if (!enabled) {
      this.securityGeneration += 1;
      if (this.securityScans > 0) {
        this.security.markStale();
        this.send({ type: 'security', report: this.security.current() });
      }
      this.clearProvenanceValues();
      this.runtime?.disconnect();
      this.inspectOpen = false;
      this.stopFlow();
      if (this.options.setShellView !== undefined) this.options.setShellView('app');
      else this.hideMapEmbedded();
      this.dismissCard();
    } else {
      this.connectRuntimeIfEnabled();
      this.updatePanel(this.inspectionSession?.card ?? null);
    }
    this.layoutHost();
    this.emitState();
    return { ...this.state };
  }

  private layoutHost(): void {
    if (this.state.config?.mode === 'embedded') {
      this.applyBounds();
    } else {
      this.layoutChrome();
    }
  }

  focusBrowserWindow(): void {
    const window = this.chromeWindow;
    if (window === null || window.isDestroyed()) {
      throw new BdtError(
        ERROR_CODES.BROWSER_NOT_CONFIGURED,
        'La ventana del navegador no está abierta.',
      );
    }
    if (window.isMinimized()) {
      window.restore();
    }
    window.show();
    window.focus();
  }

  handleWorkspaceChanged(changes: ReadonlySet<string> | null): void {
    this.firstPartyUrls.clear();
    this.hoverProvenanceCache.clear();
    this.runtimeFileCache.clear();
    this.runtimeSourceCache.clear();
    this.symbols.invalidate();
    if (changes !== null && !Array.from(changes).some(isRouteSource)) {
      this.markFlowDirty();
      return;
    }
    this.routes.invalidate();
    if (this.state.connected && this.inspectionEnabled) this.refreshInspectorRoutes();
  }

  private refreshInspectorRoutes(): void {
    const view = this.view;
    void this.routes
      .refresh()
      .then(() => {
        if (view !== this.view || !this.inspectionEnabled) return;
        this.syncInspectorRoutes();
        this.markFlowDirty();
      })
      .catch(() => undefined);
  }

  isChromeSender(sender: WebContents): boolean {
    const window = this.chromeWindow;
    if (window !== null && !window.isDestroyed() && sender === window.webContents) return true;
    const view = this.chromeView;
    return view !== null && !view.webContents.isDestroyed() && sender === view.webContents;
  }

  isPanelSender(sender: WebContents): boolean {
    return this.panel.isSender(sender);
  }

  isMapSender(sender: WebContents): boolean {
    return this.inspectWindow.isSender(sender);
  }

  chromeClear(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    this.clearRequests();
  }

  chromeDisconnect(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    this.disconnect();
  }

  chromeTogglePanel(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    const tool = this.shellInspectorState();
    this.updateShellInspector({ hidden: !tool.hidden });
  }

  chromeTogglePanelDetached(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    const tool = this.shellInspectorState();
    if (tool.detached) {
      this.updateShellInspector({ detached: false, rect: null });
      return;
    }
    const host = this.chromeWindow ?? this.window ?? this.getWindow();
    const bounds = host?.getBounds() ?? { x: 80, y: 80 };
    this.updateShellInspector({
      detached: true,
      hidden: false,
      rect: {
        x: bounds.x + 40,
        y: bounds.y + 40,
        width: tool.width,
        height: tool.height,
      },
    });
  }

  setInspectorWidth(width: number): void {
    this.inspectorWidth = Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, Math.round(width)));
    this.layoutHost();
    this.sendInspectorShellState();
  }

  resizeInspector(width: number): void {
    if (this.panelView === null || this.view === null || this.inspectorWindow !== null) return;
    const current = this.panelView.getBounds().width;
    const available = current + this.view.getBounds().width;
    if (this.panelWidthFor(available) === 0) return;
    // Un gesto contra el límite de la ventana no debe sustituir el ancho preferido.
    const next = Math.max(MIN_PANEL_WIDTH, Math.min(MAX_PANEL_WIDTH, available - MIN_PAGE_WIDTH, Math.round(width)));
    if (next !== current) this.updateShellInspector({ width: next });
  }

  setInspectorVisible(visible: boolean): void {
    const shown = visible && this.state.inspectionEnabled;
    const view = this.panelView;
    if (view !== null && !view.webContents.isDestroyed()) {
      view.setVisible(shown);
    }
    const window = this.inspectorWindow;
    if (window !== null && !window.isDestroyed()) {
      if (shown) {
        if (window.isMinimized()) window.restore();
        window.show();
      } else {
        window.hide();
      }
      this.layoutDetachedInspector();
    }
    this.layoutHost();
    this.sendInspectorShellState();
  }

  setInspectorDetached(detached: boolean): void {
    if (detached) this.detachInspector();
    else this.attachInspector();
  }

  detachInspector(): void {
    const view = this.panelView;
    if (view === null || view.webContents.isDestroyed()) return;
    this.updateShellInspector({ detached: true, hidden: false });
    const current = this.inspectorWindow;
    if (current !== null && !current.isDestroyed()) {
      current.show();
      current.focus();
      return;
    }
    const tool = this.shellInspectorState();
    const window = new BrowserWindow({
      ...windowFrameOptions(this.theme),
      x: tool.rect?.x,
      y: tool.rect?.y,
      width: tool.rect?.width ?? tool.width,
      height: tool.rect?.height ?? tool.height,
      minWidth: 320,
      minHeight: 240,
      show: false,
      backgroundColor: this.theme === 'dark' ? '#0e1116' : '#eff4fc',
      title: 'Inspector · Fullstack DevTools',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    applyWindowControlsOverlay(window, this.theme);
    window.setMenuBarVisibility(false);
    hardenSession(window.webContents.session);
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-navigate', (event) => event.preventDefault());
    window.on('close', (event) => {
      if (this.inspectorWindow !== window || this.inspectorWindowReattaching) return;
      const closed = this.requestInspectorWindowClose(() =>
        this.closeInspectorWindow(window, false),
      );
      if (!closed) event.preventDefault();
    });
    window.once('closed', () => {
      if (this.inspectorWindow !== window) return;
      const notify = !this.inspectorWindowReattaching;
      this.inspectorWindow = null;
      this.inspectorWindowReattaching = false;
      const panelView = this.panelView;
      if (panelView !== null && !panelView.webContents.isDestroyed()) {
        try {
          window.contentView.removeChildView(panelView);
        } catch {
          this.log.warn('No se pudo retirar el inspector de su ventana');
        }
        const host = this.chromeWindow ?? this.window ?? this.getWindow();
        if (host !== null && !host.isDestroyed()) host.contentView.addChildView(panelView);
      }
      this.layoutHost();
      this.sendInspectorShellState();
      if (notify) this.options.onInspectorClosed?.();
    });
    window.on('resize', () => {
      if (this.inspectorWindow === window) this.layoutDetachedInspector();
    });
    this.inspectorWindow = window;
    this.inspectorWindowReattaching = false;
    try {
      window.contentView.removeChildView(view);
    } catch {
      this.log.warn('No se pudo retirar el inspector del navegador');
    }
    window.contentView.addChildView(view);
    this.layoutDetachedInspector();
    window.once('ready-to-show', () => {
      if (this.inspectorWindow === window) window.show();
    });
    this.sendInspectorShellState();
  }

  attachInspector(): void {
    this.updateShellInspector({ detached: false, rect: null });
    const window = this.inspectorWindow;
    const view = this.panelView;
    if (window === null || window.isDestroyed()) {
      this.layoutHost();
      return;
    }
    if (view !== null && !view.webContents.isDestroyed()) {
      try {
        window.contentView.removeChildView(view);
      } catch {
        this.log.warn('No se pudo retirar el inspector de su ventana');
      }
      const host = this.chromeWindow ?? this.window ?? this.getWindow();
      if (host !== null && !host.isDestroyed()) host.contentView.addChildView(view);
    }
    this.closeInspectorWindow(window, true);
    this.layoutHost();
    this.sendInspectorShellState();
  }

  private shellInspectorState(): ShellToolState {
    const state = this.options.getShellState?.();
    if (state !== null && state !== undefined) return { ...state.tools.inspector };
    return { ...DEFAULT_SHELL_STATE.tools.inspector, width: this.inspectorWidth };
  }

  private updateShellInspector(patch: Partial<ShellToolState>): void {
    const next = { ...this.shellInspectorState(), ...patch };
    this.options.setShellTool?.('inspector', next);
    queueMicrotask(() => this.sendInspectorShellState());
  }

  private sendInspectorShellState(): void {
    const state = this.options.getShellState?.();
    const view = this.panelView;
    if (state === null || state === undefined || view === null || view.webContents.isDestroyed())
      return;
    view.webContents.send(SHELL_CHANNELS.state, state);
    this.sendChromeState();
  }

  private requestInspectorWindowClose(onClosed: () => void): boolean {
    return this.requestCodeClose('inspector-close', onClosed, false);
  }

  private sendPanelCloseBlocked(): void {
    const view = this.panelView;
    if (view === null || view.webContents.isDestroyed()) return;
    view.webContents.send(BROWSER_PANEL_CHANNELS.mapCloseBlocked, this.panelDirtyPaths);
  }

  private resolvePanelCodeAction(decision: 'save' | 'discard'): Promise<boolean> {
    const view = this.panelView;
    if (view === null || view.webContents.isDestroyed() || this.panelDirtyPaths.length === 0) {
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      this.panelCodeAction = resolve;
      view.webContents.send(BROWSER_PANEL_CHANNELS.codeAction, decision);
    });
  }

  handlePanelCodeResult(sender: WebContents, ok: unknown): void {
    if (!this.isPanelSender(sender)) return;
    const resolve = this.panelCodeAction;
    this.panelCodeAction = null;
    resolve?.(ok === true);
  }

  private closeInspectorWindow(window: BrowserWindow, reattaching: boolean): void {
    if (window.isDestroyed()) return;
    this.inspectorWindowReattaching = reattaching;
    window.close();
  }

  private layoutDetachedInspector(): void {
    const window = this.inspectorWindow;
    const view = this.panelView;
    if (window === null || window.isDestroyed() || view === null) return;
    const content = window.getContentBounds();
    view.setBounds({ x: 0, y: 0, width: content.width, height: content.height });
    view.setVisible(!this.shellInspectorState().hidden && this.state.inspectionEnabled);
  }

  mapWebContents(): WebContents | null {
    return this.inspectWindow.webContents();
  }

  highlightNode(nodeId: string): void {
    const node = this.flowState.snapshot?.nodes.find((candidate) => candidate.id === nodeId);
    if (node?.selector === null || node?.selector === undefined) return;
    this.highlightFlowElements([{ key: node.id, selector: node.selector }]);
  }

  setMapDirtyPaths(paths: readonly string[]): void {
    this.mapDirtyPaths = [...new Set(paths)];
    this.syncInspectDirtyPaths();
  }

  setPanelDirtyPaths(paths: readonly string[]): void {
    this.panelDirtyPaths = [...new Set(paths)];
    this.syncInspectDirtyPaths();
  }

  private syncInspectDirtyPaths(): void {
    this.inspectWindow.setDirtyPaths([
      ...new Set([...this.mapDirtyPaths, ...this.panelDirtyPaths]),
    ]);
  }

  handleChromeReady(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    this.chromeReady.add(sender);
    sender.send(BROWSER_CHROME_CHANNELS.preferences, this.preferences);
    this.sendChromeState();
  }

  handlePanelReady(sender: WebContents): void {
    if (this.inspectWindow.handleReady(sender)) {
      this.options.mapTools.register(sender);
      this.options.onMapReady?.(sender);
      return;
    }
    if (!this.panel.handleReady(sender)) return;
    this.updatePanel(this.inspectionSession?.card ?? null);
    this.sendInspectorShellState();
  }

  highlightFlowElements(targets: Array<{ key: string | null; selector: string }>): void {
    this.inspector?.highlightRefs(targets);
  }

  private get flowOpen(): boolean {
    return this.inspectOpen;
  }

  private windowState(): FlowMapState {
    return {
      ...this.flowState,
      sqlCapture: this.sqlCaptureView(),
      jsonCapture: this.jsonCaptureView(),
    };
  }

  private updateFlowWindows(): void {
    this.options.mapTools.updateMap(this.windowState());
  }

  private scheduleDataPush(kind: 'json' | 'requests' | 'both'): void {
    if (!this.flowOpen) return;
    if (kind !== 'requests') this.jsonPushPending = true;
    if (kind !== 'json') this.requestPushPending = true;
    if (this.dataPushTimer !== null) return;
    this.dataPushTimer = setTimeout(() => {
      const json = this.jsonPushPending;
      const requests = this.requestPushPending;
      this.dataPushTimer = null;
      this.jsonPushPending = false;
      this.requestPushPending = false;
      if (json) this.pushJsonState();
      if (requests) this.pushRequestState();
    }, JSON_PUSH_MS);
  }

  private cancelDataPush(): void {
    if (this.dataPushTimer !== null) clearTimeout(this.dataPushTimer);
    this.dataPushTimer = null;
    this.jsonPushPending = false;
    this.requestPushPending = false;
  }

  private pushJsonState(): void {
    if (!this.flowOpen) return;
    const movements = [...this.runtimeJson.values()].sort((left, right) => right.at - left.at);
    const payload: FlowJsonState = { capture: this.jsonCaptureView(), movements };
    this.options.mapTools.updateJson(payload);
  }

  // Los cuerpos de petición se envían una sola vez, igual que los movimientos JSON; el
  // preload los conserva en caché y aquí solo se marca que ya viajaron.
  private requestWeightBytes(requests: readonly CapturedRequest[]): Map<string, RequestWeight> {
    const out = new Map<string, RequestWeight>();
    for (const request of requests) {
      const sent = request.requestBody;
      const received = request.responseBody;
      if (sent === null && received === null) continue;
      out.set(request.id, {
        bytes:
          (sent === null ? 0 : textBytes(sent.text)) +
          (received === null ? 0 : textBytes(received.text)),
        truncated: (sent?.truncated ?? false) || (received?.truncated ?? false),
      });
    }
    return out;
  }

  private pushRequestState(): void {
    if (!this.flowOpen) return;
    const buffer = this.buffer;
    if (buffer === null) return;
    const payload: FlowRequestState = { requests: buffer.all() };
    this.options.mapTools.updateRequests(payload);
  }

  private sqlCaptureView(): FlowSqlCaptureState | null {
    if (this.sqlCaptureInfo === null) return null;
    return {
      ...this.sqlCaptureInfo,
      drivers: [...this.sqlCaptureInfo.drivers],
      executions: this.sqlExecutions,
      sampled: this.sqlSampled,
      lastAt: this.sqlLastAt,
    };
  }

  private jsonCaptureView(): FlowJsonCaptureState | null {
    if (this.jsonCaptureInfo === null) return null;
    return {
      ...this.jsonCaptureInfo,
      hooks: [...this.jsonCaptureInfo.hooks],
      movements: this.jsonMovements,
      bodies: this.jsonBodies,
      lastAt: this.jsonLastAt,
    };
  }

  private startFlow(): void {
    this.flowState = {
      open: true,
      building: true,
      error: null,
      snapshot: this.flowState.snapshot,
    };
    this.updateFlowWindows();
    this.scheduleDataPush('both');
    void this.refreshFlow(true).finally(() => {
      this.scheduleAutoResolve();
    });
  }

  private stopFlow(): void {
    this.stopAutoResolve();
    this.flowGeneration += 1;
    this.flowBuilding = false;
    this.flowDirty = false;
    if (this.flowTimer !== null) {
      clearTimeout(this.flowTimer);
      this.flowTimer = null;
    }
    this.cancelDataPush();
    if (this.inventoryTimer !== null) {
      clearTimeout(this.inventoryTimer);
      this.inventoryTimer = null;
    }
    this.flowState = {
      open: false,
      building: false,
      error: null,
      snapshot: this.flowState.snapshot,
    };
    this.updateFlowWindows();
    this.updatePanel(this.inspectionSession?.card ?? null);
    this.inspector?.refreshHover();
  }

  private handleInspectWindowClosed(): void {
    this.mapEmbeddedHidden = true;
    if (!this.inspectOpen) return;
    this.inspectOpen = false;
    this.stopFlow();
  }

  private ensureMapOpen(): boolean {
    if (
      this.pendingMapCloseAction !== null ||
      this.view === null ||
      !this.state.connected ||
      !this.state.inspectionEnabled
    )
      return false;
    if (this.inspectOpen) return true;
    this.inspectOpen = true;
    this.cancelHover();
    this.inspectWindow.open();
    const contents = this.inspectWindow.webContents();
    if (contents !== null) {
      this.trackShift(contents);
    }
    this.startFlow();
    return true;
  }

  showMapEmbedded(): void {
    if (!this.ensureMapOpen()) return;
    this.mapEmbeddedHidden = false;
    if (this.inspectWindow.isDetached()) {
      this.inspectWindow.setVisible(true);
      this.inspectWindow.focus();
      return;
    }
    const window = this.window ?? this.getWindow();
    if (window === null || window.isDestroyed()) return;
    this.inspectWindow.attach(window, this.mapBounds);
    this.inspectWindow.setVisible(true);
  }

  hideMapEmbedded(): void {
    this.mapEmbeddedHidden = true;
    this.inspectWindow.setVisible(false);
  }

  detachMap(): boolean {
    if (!this.ensureMapOpen()) return false;
    this.mapEmbeddedHidden = false;
    if (this.inspectWindow.isDetached()) {
      this.inspectWindow.setVisible(true);
      this.inspectWindow.focus();
      return true;
    }
    this.showMapEmbedded();
    this.inspectWindow.detach();
    return true;
  }

  attachMap(): void {
    this.showMapEmbedded();
  }

  setMapOpen(open: boolean): void {
    if (!open) {
      if (this.options.setShellView !== undefined) this.options.setShellView('app');
      else this.hideMapEmbedded();
      return;
    }
    if (!this.ensureMapOpen()) return;
    if (this.options.setShellView !== undefined) this.options.setShellView('map');
    else this.showMapEmbedded();
  }

  private markFlowDirty(): void {
    if (!this.flowOpen) return;
    this.flowDirty = true;
    this.scheduleFlowRefresh();
  }

  private scheduleFlowRefresh(): void {
    if (!this.flowOpen || this.flowTimer !== null || this.flowBuilding || this.state.loading) return;
    this.flowTimer = setTimeout(() => {
      this.flowTimer = null;
      void this.refreshFlow(false);
    }, FLOW_REFRESH_MS);
  }

  private async refreshFlow(refreshRoutes: boolean): Promise<void> {
    if (!this.flowOpen) return;
    // Mientras la página carga, las peticiones llegan a ráfagas: reconstruir el mapa
    // en cada ráfaga compite con la carga y la frena. Se reconstruye al terminar.
    if ((!refreshRoutes && this.state.loading) || this.flowBuilding) {
      this.flowDirty = true;
      return;
    }
    const generation = ++this.flowGeneration;
    this.flowBuilding = true;
    this.flowDirty = false;
    if (!this.flowState.building) {
      this.flowState = { ...this.flowState, open: true, building: true, error: null };
      this.updateFlowWindows();
    }
    try {
      if (refreshRoutes) {
        await Promise.all([
          this.routes.refresh(),
          this.ensureFrontendFramework(),
          this.refreshInventory(false),
        ]);
        this.syncInspectorRoutes();
      }
      if (generation !== this.flowGeneration || !this.flowOpen) return;
      const started = Date.now();
      const requests = this.buffer?.all() ?? [];
      const snapshot = buildFlowSnapshot({
        traces: this.flowLedger.all(),
        requests,
        routes: this.routes.all(),
        databases: this.routes.databases(),
        revision: ++this.flowRevision,
        frontend: this.frontendFramework,
        workspaceOpen: this.options.getWorkspaceRoot() !== null,
        workspaceFiles: this.options.getWorkspaceFiles(),
        inventory: this.inventory,
        interactions: this.flowInteractions.summariesAll(),
        references: this.flowInteractions.referencesAll(),
        occurrences: this.flowInteractions.occurrenceList(),
        runtimeLinks: this.runtimeLinks.all(),
        runtimeHandlers: this.runtimeHandlers.all(),
        runtimeSql: [...this.runtimeSql.values()],
        runtimeJson: [...this.runtimeJson.values()],
      });
      await this.nodeWeights.apply(snapshot, {
        rootPath: this.options.getWorkspaceRoot(),
        requestBytes: this.requestWeightBytes(requests),
      });
      if (generation !== this.flowGeneration || !this.flowOpen) return;
      this.flowState = { open: true, building: false, error: null, snapshot };
      this.updateFlowWindows();
      this.log.info('Mapa de flujo construido', {
        ms: Date.now() - started,
        nodes: snapshot.nodes.length,
        edges: snapshot.edges.length,
        clicks: snapshot.stats.clicks,
        interactions: snapshot.stats.interactions,
        controls: snapshot.stats.controls,
        requests: snapshot.stats.requests,
      });
    } catch (error) {
      if (generation !== this.flowGeneration || !this.flowOpen) return;
      this.flowState = {
        ...this.flowState,
        open: true,
        building: false,
        error: error instanceof Error ? error.message : String(error),
      };
      this.updateFlowWindows();
      this.log.warn('No se pudo construir el mapa de flujo', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      if (generation === this.flowGeneration) {
        this.flowBuilding = false;
        if (this.flowDirty && this.flowOpen) {
          this.scheduleFlowRefresh();
        }
      }
    }
  }

  private resetFlow(): void {
    this.cancelDataPush();
    this.inspectOpen = false;
    this.flowGeneration += 1;
    this.flowBuilding = false;
    this.flowDirty = false;
    if (this.flowTimer !== null) {
      clearTimeout(this.flowTimer);
      this.flowTimer = null;
    }
    if (this.inventoryTimer !== null) {
      clearTimeout(this.inventoryTimer);
      this.inventoryTimer = null;
    }
    this.flowLedger.clear();
    this.runtimeSql.clear();
    this.sqlCaptureInfo = null;
    this.sqlExecutions = 0;
    this.sqlSampled = 0;
    this.sqlLastAt = null;
    this.runtimeJson.clear();
    this.jsonCaptureInfo = null;
    this.jsonMovements = 0;
    this.jsonBodies = 0;
    this.jsonLastAt = null;
    this.flowInteractions.clear();
    this.runtimeLinks.clear();
    this.runtimeHandlers.clear();
    this.resetAutoResolve();
    this.inventory = [];
    this.inventoryKey = '';
    this.frontendFramework = null;
    this.frontendFrameworkUrl = null;
    this.frontendDetection = null;
    this.frontendDetectionUrl = null;
    this.flowState = { open: false, building: false, error: null, snapshot: null };
    this.options.mapTools.reset();
    this.updateFlowWindows();
  }

  private scheduleInventoryRefresh(delay = 800): void {
    if (!this.flowOpen || this.inventoryTimer !== null) return;
    this.inventoryTimer = setTimeout(() => {
      this.inventoryTimer = null;
      void this.refreshInventory();
    }, delay);
  }

  private async refreshInventory(schedule = true): Promise<void> {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    if (!this.flowOpen || !this.state.connected || !this.state.inspectionEnabled || this.state.loading) return;
    const documentId = this.observationDocument;
    const generation = this.autoResolveGeneration;
    const contents = view.webContents;
    let url: string;
    try {
      url = contents.getURL();
    } catch (error) {
      void error;
      return;
    }
    if (!url.startsWith('http://') && !url.startsWith('https://')) return;
    if (this.inventoryRunning) {
      this.scheduleInventoryRefresh(600);
      return;
    }
    this.inventoryRunning = true;
    try {
      let result: unknown;
      if (contents.debugger.isAttached()) {
        // Runtime.evaluate espera la promesa del inventario por tandas sin
        // bloquear el hilo de la página durante todo el recorrido.
        const response = (await contents.debugger.sendCommand('Runtime.evaluate', {
          expression: INVENTORY_SCRIPT,
          awaitPromise: true,
          returnByValue: true,
          silent: true,
        })) as { result?: { value?: unknown } };
        result = response.result?.value;
      } else {
        result = await contents.executeJavaScript(INVENTORY_SCRIPT);
      }
      if (this.view !== view || !this.flowOpen || !this.inspectionEnabled ||
          documentId !== this.observationDocument || generation !== this.autoResolveGeneration) return;
      const controls = parseInventory(result);
      const signature = inventorySignature(controls);
      const changed = signature !== this.inventoryKey;
      this.inventory = controls;
      this.inventoryKey = signature;
      if (changed && schedule) {
        this.markFlowDirty();
        this.scheduleAutoResolve();
      }
    } catch (error) {
      this.log.debug('No se pudo inventariar los controles de la página', {
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      this.inventoryRunning = false;
    }
  }

  private resetAutoResolve(): void {
    this.autoResolved.clear();
    this.autoResolveWanted = false;
    this.stopAutoResolve();
  }

  private stopAutoResolve(): void {
    this.autoResolveGeneration += 1;
    this.autoResolveWanted = false;
    if (this.autoResolveTimer !== null) {
      clearTimeout(this.autoResolveTimer);
      this.autoResolveTimer = null;
    }
  }

  private scheduleAutoResolve(delay = 600): void {
    if (!this.flowOpen || !this.state.connected || !this.state.inspectionEnabled) return;
    if (this.autoResolveRunning) {
      this.autoResolveWanted = true;
      return;
    }
    if (this.autoResolveTimer !== null) return;
    const generation = this.autoResolveGeneration;
    this.autoResolveTimer = setTimeout(() => {
      this.autoResolveTimer = null;
      if (generation !== this.autoResolveGeneration) return;
      void this.runAutoResolve();
    }, delay);
  }

  private async runAutoResolve(): Promise<void> {
    if (this.autoResolveRunning || !this.flowOpen) return;
    const inspector = this.inspector;
    if (inspector === null) return;
    const generation = this.autoResolveGeneration;
    this.autoResolveRunning = true;
    try {
      while (this.flowOpen && generation === this.autoResolveGeneration) {
        const ref = this.nextAutoResolveRef();
        if (ref === null) break;
        this.autoResolved.add(ref.key);
        let resolution: HoverResolution | null = null;
        try {
          // Sin procedencia: recorrer el estado de React por cada control bloquea
          // la página justo cuando el usuario interactúa. Solo manejador y elemento.
          resolution = await inspector.resolveRef(ref, true, false);
        } catch (error) {
          this.log.debug('No se pudo resolver el control indexado', {
            message: error instanceof Error ? error.message : String(error),
            element: ref.selector,
          });
        }
        if (!this.flowOpen || generation !== this.autoResolveGeneration) break;
        if (resolution !== null) {
          this.recordRuntimeResolution(resolution.element, resolution.handler, true);
        }
        await new Promise<void>((resolve) => {
          setTimeout(resolve, 20);
        });
      }
    } finally {
      this.autoResolveRunning = false;
      if (this.autoResolveWanted && this.flowOpen) {
        this.autoResolveWanted = false;
        this.scheduleAutoResolve(200);
      }
    }
  }

  private nextAutoResolveRef(): PageElementRef | null {
    for (const control of this.inventory) {
      if (this.autoResolved.has(control.key)) continue;
      if (control.kind === 'page' || control.selector === '' || control.selector === 'document') {
        continue;
      }
      return control;
    }
    for (const ref of this.flowInteractions.referencesAll()) {
      if (this.autoResolved.has(ref.key)) continue;
      if (ref.kind === 'page' || ref.selector === '' || ref.selector === 'document') continue;
      return ref;
    }
    return null;
  }

  private handlePageChanged(): void {
    this.observationDocument += 1;
    this.clearProvenanceValues();
    this.inventory = [];
    this.inventoryKey = '';
    this.runtimeHandlers.clear();
    this.hoverResolutionCache = null;
    // El mundo aislado se recrea en cada navegación: el bloqueo de la tarjeta no sobrevive.
    this.hoverTipFrozen = false;
    this.resetAutoResolve();
    this.markFlowDirty();
    if (this.flowOpen && !this.state.loading) this.scheduleInventoryRefresh(0);
  }

  private isWorkspaceUrl(url: string): boolean {
    const cached = this.firstPartyUrls.get(url);
    if (cached !== undefined) return cached;
    const root = this.options.getWorkspaceRoot();
    const resolved = root === null ? null : normalizeCodeLocation(root, { path: url, line: 1 });
    const firstParty = resolved !== null;
    this.firstPartyUrls.set(url, firstParty);
    return firstParty;
  }

  private async ensureFrontendFramework(): Promise<string | null> {
    if (!this.inspectionEnabled) return null;
    const contents = this.view?.webContents;
    if (contents === undefined || contents.isDestroyed()) return null;
    let url: string;
    try {
      url = contents.getURL();
    } catch (error) {
      this.log.debug('No se pudo leer la URL para detectar el frontend', {
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
    if (url === '' || url === 'about:blank') return null;
    if (url === this.frontendFrameworkUrl) return this.frontendFramework;
    if (this.frontendDetection !== null && this.frontendDetectionUrl === url) {
      return this.frontendDetection;
    }
    const detection = this.detectFrontendFramework(contents, url);
    this.frontendDetection = detection;
    this.frontendDetectionUrl = url;
    try {
      return await detection;
    } finally {
      if (this.frontendDetection === detection) {
        this.frontendDetection = null;
        this.frontendDetectionUrl = null;
      }
    }
  }

  private async detectFrontendFramework(
    contents: WebContents,
    url: string,
  ): Promise<string | null> {
    try {
      const result = await Promise.race([
        contents.executeJavaScript(FRONTEND_FRAMEWORK_SCRIPT),
        new Promise<null>((resolve) => {
          setTimeout(() => resolve(null), 1500);
        }),
      ]);
      if (this.view?.webContents !== contents) return this.frontendFramework;
      const label = typeof result === 'string' ? result.trim().slice(0, 40) : '';
      this.frontendFramework = label === '' ? null : label;
      this.frontendFrameworkUrl = url;
      this.markFlowDirty();
      return this.frontendFramework;
    } catch (error) {
      if (this.view?.webContents !== contents) return this.frontendFramework;
      this.frontendFramework = null;
      this.frontendFrameworkUrl = url;
      this.log.debug('No se pudo detectar el framework frontend', {
        message: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  navigateFromChrome(sender: WebContents, rawInput: string): void {
    if (!this.isChromeSender(sender)) return;
    const view = this.view;
    if (view === null) {
      throw new BdtError(ERROR_CODES.BROWSER_NOT_CONFIGURED, 'No hay una página conectada.');
    }
    const trimmed = rawInput.trim();
    if (trimmed === '') {
      throw new BdtError(ERROR_CODES.BROWSER_CONFIG_INVALID, 'Escribe una dirección para navegar.');
    }
    const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
    let url: URL;
    try {
      url = new URL(withScheme);
    } catch {
      throw new BdtError(ERROR_CODES.BROWSER_CONFIG_INVALID, 'La dirección no es válida.');
    }
    if (!this.isAllowedNavigation(url.toString())) {
      throw new BdtError(
        ERROR_CODES.BROWSER_CONFIG_INVALID,
        'Solo se puede navegar al frontend o al backend configurados.',
      );
    }
    this.state = { ...this.state, loading: true, error: null };
    this.emitState();
    void view.webContents.loadURL(url.toString()).catch((error: unknown) => {
      if (this.view !== view) return;
      this.log.warn('No se pudo navegar desde la barra de direcciones', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  chromeBack(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    const contents = this.view?.webContents;
    if (contents === undefined || contents.isDestroyed()) return;
    if (contents.navigationHistory.canGoBack()) {
      contents.navigationHistory.goBack();
    }
  }

  chromeForward(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    const contents = this.view?.webContents;
    if (contents === undefined || contents.isDestroyed()) return;
    if (contents.navigationHistory.canGoForward()) {
      contents.navigationHistory.goForward();
    }
  }

  chromeReload(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    this.reload();
  }

  chromeToggleInspection(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    this.setInspection(!this.state.inspectionEnabled);
  }

  chromeToggleHoverTip(sender: WebContents): void {
    if (!this.isChromeSender(sender)) return;
    const pinned = this.preferences.provenanceActivation !== 'always';
    const preferences: ShellPreferences = {
      ...this.preferences,
      provenanceActivation: pinned ? 'always' : 'shift',
    };
    if (this.options.setShellPreferences !== undefined) {
      this.options.setShellPreferences(preferences);
    } else {
      this.setPreferences(preferences);
    }
  }

  private setTipFrozen(frozen: boolean): void {
    if (this.hoverTipFrozen === frozen) return;
    if (frozen && !this.state.inspectionEnabled) return;
    this.hoverTipFrozen = frozen;
    this.inspector?.setTipFrozen(frozen);
    if (!frozen) this.inspector?.refreshHover();
  }

  // La vista inspeccionada y la ventana del mapa leen Ctrl en su propio mundo para no
  // alternar el bloqueo dos veces por pulsación; aquí solo lo hacen las superficies de la app.
  private trackShift(contents: WebContents, ctrlFreezesTip = false): void {
    if (this.shiftTracked.has(contents)) return;
    this.shiftTracked.add(contents);
    contents.on('before-input-event', (_event, input) => {
      if (ctrlFreezesTip) {
        if (input.type === 'keyDown' && input.key === 'Control' && !input.isAutoRepeat) {
          this.ctrlPressedAt.set(contents, Date.now());
          return;
        }
        if (input.type === 'keyDown' && input.key !== 'Control') {
          this.ctrlPressedAt.delete(contents);
        }
        if (input.type === 'keyUp' && input.key === 'Control') {
          const pressedAt = this.ctrlPressedAt.get(contents);
          this.ctrlPressedAt.delete(contents);
          if (pressedAt !== undefined && Date.now() - pressedAt <= 350) {
            this.setTipFrozen(!this.hoverTipFrozen);
          }
          return;
        }
      }
      if (input.key !== 'Shift') return;
      if (input.type === 'keyDown') {
        this.setShiftHeld(true);
      } else if (input.type === 'keyUp') {
        this.setShiftHeld(false);
      }
    });
    contents.on('blur', () => {
      this.ctrlPressedAt.delete(contents);
      this.setShiftHeld(false);
    });
    contents.on('destroyed', () => {
      this.ctrlPressedAt.delete(contents);
      this.setShiftHeld(false);
    });
  }

  private setShiftHeld(held: boolean): void {
    if (this.shiftHeld === held) return;
    this.shiftHeld = held;
    if (held) this.jsonProvenanceDirty = true;
    this.syncProvenanceView();
    this.inspectWindow.setShiftHeld(held);
    if (held && this.inspectionMode === 'html' && this.inspectionEnabled) {
      this.hoverResolutionCache = null;
      this.inspector?.refreshHover();
    }
  }

  selectPanelRequest(requestId: string): void {
    const session = this.inspectionSession;
    if (session === null) return;
    const request = session.requests.get(requestId);
    if (request === undefined) return;
    session.selectedByUser = true;
    this.selectRequest(session, request);
  }

  selectPanelMode(mode: InspectionMode): void {
    if (!INSPECTION_MODES.includes(mode) || mode === this.inspectionMode) return;
    this.inspectionMode = mode;
    this.cancelHover();
    this.updatePanel(this.inspectionSession?.card ?? null);
    this.inspector?.refreshHover();
  }

  dismissCard(): void {
    this.cancelHover();
    this.cancelInspection();
    this.updatePanel(null);
  }

  private cancelHover(): void {
    this.hoverSequence += 1;
    this.hoverPending = null;
    this.hoverResolutionCache = null;
    this.inspector?.hideTooltip();
    this.inspector?.applyProvenance([]);
  }

  private cancelInspection(): void {
    const session = this.inspectionSession;
    this.inspectionSession = null;
    if (session?.timer !== null && session?.timer !== undefined) {
      clearTimeout(session.timer);
    }
  }

  handleWindowClosed(): void {
    const tornDown = this.teardownConnection();
    this.window = null;
    if (tornDown) this.state = idleState(null, this.inspectionEnabled);
  }

  dispose(): void {
    this.teardownConnection();
    this.window = null;
  }

  private createChromeWindow(): BrowserWindow {
    const window = new BrowserWindow({
      ...windowFrameOptions(this.theme),
      width: 1360,
      height: 880,
      minWidth: 900,
      minHeight: 520,
      show: false,
      backgroundColor: this.theme === 'dark' ? '#0e1116' : '#eff4fc',
      title: 'Navegador · Fullstack DevTools',
      autoHideMenuBar: true,
      webPreferences: {
        preload: this.options.chromePreloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    applyWindowControlsOverlay(window, this.theme);
    window.setMenuBarVisibility(false);
    const chromeContents = window.webContents;
    hardenSession(chromeContents.session);
    chromeContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    chromeContents.on('will-navigate', (event) => {
      event.preventDefault();
    });
    chromeContents.on('will-redirect', (event) => {
      event.preventDefault();
    });
    window.once('ready-to-show', () => {
      if (this.chromeWindow === window) {
        window.show();
      }
    });
    window.on('resize', () => {
      if (this.chromeWindow === window) {
        this.layoutChrome();
      }
    });
    window.on('close', (event) => {
      if (this.chromeWindow !== window) return;
      const closed = this.requestWindowClose(() => {
        if (!window.isDestroyed()) window.close();
      });
      if (!closed) event.preventDefault();
    });
    window.on('closed', () => {
      if (this.chromeWindow !== window) return;
      this.chromeWindow = null;
      this.chromeReady.delete(chromeContents);
      if (this.teardownConnection()) {
        this.state = idleState(null, this.inspectionEnabled);
        this.emitState();
      }
    });
    this.chromeWindow = window;
    void window.loadURL(CHROME_URL).catch((error: unknown) => {
      this.log.warn('No se pudo cargar la barra del navegador', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
    return window;
  }

  private createChromeView(host: BrowserWindow): void {
    const view = new WebContentsView({
      webPreferences: {
        partition: CHROME_PARTITION,
        preload: this.options.chromePreloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webviewTag: false,
        spellcheck: false,
        allowRunningInsecureContent: false,
      },
    });
    view.setBackgroundColor(this.theme === 'dark' ? '#0e1116' : '#eff4fc');
    view.setVisible(false);
    hardenSession(view.webContents.session);
    const contents = view.webContents;
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', (event) => event.preventDefault());
    contents.on('will-redirect', (event) => event.preventDefault());
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('destroyed', () => this.chromeReady.delete(contents));
    host.contentView.addChildView(view);
    this.chromeView = view;
    void contents.loadURL(CHROME_URL).catch((error: unknown) => {
      this.log.warn('No se pudo cargar la barra integrada del navegador', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  private layoutChrome(): void {
    const window = this.chromeWindow;
    if (window === null || window.isDestroyed() || this.view === null) return;
    const content = window.getContentBounds();
    const height = Math.max(0, content.height - CHROME_HEIGHT);
    this.applyHostLayout(0, CHROME_HEIGHT, content.width, height, height > 0);
  }

  private applyHostLayout(
    x: number,
    y: number,
    width: number,
    height: number,
    visible: boolean,
  ): void {
    const view = this.view;
    if (view === null) return;
    const chromeView = this.chromeView;
    const chromeHeight = Math.min(CHROME_HEIGHT, height);
    if (chromeView !== null && !chromeView.webContents.isDestroyed()) {
      chromeView.setBounds({ x, y, width, height: chromeHeight });
      chromeView.setVisible(visible && chromeHeight > 0);
    }
    const contentY = y + chromeHeight;
    const contentHeight = Math.max(0, height - chromeHeight);
    const panelView = this.panelView;
    const panelWidth = this.panelWidthFor(width);
    const pageWidth = Math.max(0, width - panelWidth);
    view.setBounds({ x, y: contentY, width: pageWidth, height: contentHeight });
    view.setVisible(visible && pageWidth > 0 && contentHeight > 0);
    if (panelView === null) return;
    if (panelWidth > 0) {
      panelView.setBounds({
        x: x + pageWidth,
        y: contentY,
        width: panelWidth,
        height: contentHeight,
      });
    }
    panelView.setVisible(visible && panelWidth > 0 && contentHeight > 0);
  }

  private panelWidthFor(width: number): number {
    const tool = this.shellInspectorState();
    if (
      !this.state.inspectionEnabled ||
      tool.hidden ||
      tool.detached ||
      this.inspectorWindow !== null ||
      width < MIN_PAGE_WIDTH + MIN_PANEL_WIDTH
    ) {
      return 0;
    }
    return Math.min(this.inspectorWidth, width - MIN_PAGE_WIDTH, MAX_PANEL_WIDTH);
  }

  private hardenView(view: WebContentsView): void {
    const session = view.webContents.session;
    if (!this.sessionHardened) {
      hardenSession(session);
      session.on('will-download', (event) => {
        event.preventDefault();
        this.log.warn('Descarga bloqueada en la página inspeccionada');
      });
      this.sessionHardened = true;
    }
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  }

  private wireView(view: WebContentsView): void {
    const contents = view.webContents;
    const isCurrent = (): boolean => this.view === view;

    contents.on('will-navigate', (event, url) => {
      if (!isCurrent()) return;
      if (!this.isAllowedNavigation(url)) {
        event.preventDefault();
        this.log.warn('Navegación de la página bloqueada', { url: maskUrl(url) });
      }
    });
    contents.on('will-redirect', (event, url) => {
      if (!isCurrent()) return;
      if (!this.isAllowedNavigation(url)) {
        event.preventDefault();
        this.log.warn('Redirección de la página bloqueada', { url: maskUrl(url) });
      }
    });
    contents.on('did-start-navigation', (details) => {
      if (isCurrent() && details.isMainFrame && !details.isSameDocument) this.observationDocument += 1;
    });
    contents.on('did-start-loading', () => {
      if (!isCurrent()) return;
      this.securityGeneration += 1;
      this.security.markStale();
      this.send({ type: 'security', report: this.security.current() });
      this.state = { ...this.state, loading: true };
      this.emitState();
    });
    contents.on('did-stop-loading', () => {
      if (!isCurrent()) return;
      this.state = {
        ...this.state,
        loading: false,
        currentUrl: maskUrl(contents.getURL()),
        captureActive: contents.debugger.isAttached(),
      };
      this.emitState();
      if (this.flowOpen) {
        this.markFlowDirty();
        this.scheduleInventoryRefresh(250);
      }
    });
    contents.on('did-finish-load', () => {
      if (!isCurrent()) return;
      this.handlePageChanged();
      if (this.inspectionEnabled) void this.ensureFrontendFramework();
    });
    contents.on('did-navigate', (_event, url) => {
      if (!isCurrent()) return;
      const masked = maskUrl(url);
      this.state = { ...this.state, currentUrl: masked, error: null };
      this.handlePageChanged();
      this.recordActivity({
        category: 'frontend',
        title: 'Navegación de la página',
        detail: masked,
      });
      this.emitState();
    });
    contents.on('did-navigate-in-page', (_event, url) => {
      if (!isCurrent()) return;
      const masked = maskUrl(url);
      this.state = { ...this.state, currentUrl: masked };
      this.recordActivity({
        category: 'frontend',
        title: 'Navegación interna',
        detail: masked,
      });
      this.emitState();
    });
    contents.on('page-title-updated', (_event, title) => {
      if (!isCurrent()) return;
      const clean = shorten(title, 256);
      this.state = { ...this.state, title: clean };
      const window = this.chromeWindow;
      if (window !== null && !window.isDestroyed()) {
        window.setTitle(
          clean === '' ? 'Navegador · Fullstack DevTools' : `${clean} · Fullstack DevTools`,
        );
      }
      this.emitState();
    });
    contents.on(
      'did-fail-load',
      (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        if (!isCurrent() || !isMainFrame || errorCode === -3) return;
        const target = maskUrl(validatedURL);
        const message = `No se pudo cargar ${shorten(target, 512)} (${shorten(errorDescription, 160)}).`;
        this.state = {
          ...this.state,
          loading: false,
          error: message,
        };
        this.recordActivity({
          category: 'frontend',
          tone: 'error',
          title: 'Fallo al cargar la página',
          detail: message,
        });
        this.emitState();
      },
    );
    contents.on('render-process-gone', (_event, details) => {
      if (!isCurrent()) return;
      this.state = {
        ...this.state,
        loading: false,
        captureActive: false,
        error: `El proceso de la página se detuvo (${details.reason}).`,
      };
      this.recordActivity({
        category: 'frontend',
        tone: 'error',
        title: 'El proceso de la página se detuvo',
        detail: details.reason,
      });
      this.emitState();
    });
  }

  private isAllowedNavigation(rawUrl: string): boolean {
    const config = this.state.config;
    if (config === null) return false;
    try {
      const url = new URL(rawUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
      if (url.username !== '' || url.password !== '') return false;
      return url.origin === config.frontend.origin || url.origin === config.backend.origin;
    } catch {
      return false;
    }
  }

  private setDebuggerEnabled(enabled: boolean): Promise<void> {
    const view = this.view;
    const run = this.debuggerGate.then(() => {
      if (view !== this.view || enabled !== this.inspectionEnabled) return;
      return this.applyDebuggerEnabled(enabled);
    });
    this.debuggerGate = run.catch(() => undefined);
    return run;
  }

  private async applyDebuggerEnabled(enabled: boolean): Promise<void> {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    const target = view.webContents.debugger;
    if (!target.isAttached()) return;
    if (enabled === this.debuggerEnabled) return;
    if (enabled) {
      try {
        await withTimeout(target.sendCommand('Debugger.enable'), 'Debugger.enable');
        await target.sendCommand('Debugger.setSkipAllPauses', { skip: true });
        // Capturar la pila asíncrona completa obliga a V8 a retener una traza por cada
        // promesa de la página; solo se usa el primer frame de la pila síncrona.
        await target.sendCommand('Debugger.setAsyncCallStackDepth', { maxDepth: 0 });
      } catch (error) {
        await target.sendCommand('Debugger.disable').catch(() => undefined);
        this.log.warn('No se pudo activar el dominio Debugger', {
          message: error instanceof Error ? error.message : String(error),
        });
        throw error;
      }
      if (this.view === view) this.debuggerEnabled = true;
      return;
    }
    this.debuggerEnabled = false;
    await target.sendCommand('Debugger.disable').catch(() => undefined);
    if (this.view !== view) return;
    this.inspector?.dropScriptCaches();
    this.security.handleMessage('Debugger.globalObjectCleared', {});
  }

  private async attachCapture(view: WebContentsView): Promise<void> {
    const target = view.webContents.debugger;
    target.attach('1.3');
    try {
      await withTimeout(target.sendCommand('Network.enable'), 'Network.enable');
      await withTimeout(target.sendCommand('Runtime.enable'), 'Runtime.enable');
      await target.sendCommand('Log.enable').catch(() => undefined);
      if (this.view !== view) return;
      this.debuggerEnabled = false;
      this.debuggerGate = Promise.resolve();
      if (this.state.inspectionEnabled) {
        await this.setDebuggerEnabled(true);
      }
      this.log.debug('Captura CDP activa');
    } catch (error) {
      if (target.isAttached()) target.detach();
      throw error;
    }

    target.on('message', (_event, method, params) => {
      if (this.view !== view) return;
      this.security.handleMessage(method, params);
      this.inspector?.handleMessage(method, params);
      this.handleCdpMessage(method, params);
    });
    target.on('detach', (_event, reason) => {
      if (this.view !== view) return;
      this.log.warn('Depurador CDP desadjuntado', { reason });
      this.debuggerEnabled = false;
      this.state = { ...this.state, captureActive: false };
      this.emitState();
    });
  }

  private async installInspector(view: WebContentsView): Promise<void> {
    const inspector = new ClickInspector((signal) => {
      this.onInspectorSignal(signal);
    }, this.log);
    this.inspector = inspector;
    this.hoverTipFrozen = false;
    try {
      await inspector.install(view.webContents.debugger);
      if (this.inspector !== inspector || view !== this.view) return;
      inspector.setEnabled(this.state.inspectionEnabled);
      inspector.setHoverTipPinned(this.hoverTipPinned);
      this.syncProvenanceView();
    } catch (error) {
      if (this.inspector !== inspector || view !== this.view) return;
      this.inspector = null;
      inspector.dispose();
      this.setInspection(false);
      this.log.warn('La inspección por clic no está disponible', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private onInspectorSignal(signal: InspectorSignal): void {
    if (signal.kind === 'escape') {
      this.dismissCard();
      return;
    }
    if (signal.kind === 'hover') {
      this.onHoverSignal(signal);
      return;
    }
    if (signal.kind === 'hover-end') {
      this.cancelHover();
      return;
    }
    if (signal.kind === 'dom-changed') {
      this.scheduleInventoryRefresh();
      return;
    }
    if (signal.kind === 'tip-frozen') {
      if (this.hoverTipFrozen === signal.frozen) return;
      this.hoverTipFrozen = signal.frozen;
      if (!signal.frozen) this.inspector?.refreshHover();
      return;
    }
    if (signal.kind === 'reveal') {
      this.revealHoverCode(signal);
      return;
    }
    if (signal.kind === 'interaction') {
      if (!this.state.connected || !this.state.inspectionEnabled) return;
      this.flowInteractions.record(signal.ref, signal.event, signal.at);
      this.markFlowDirty();
      return;
    }
    if (this.state.connected && this.state.inspectionEnabled && signal.ref !== null) {
      this.flowInteractions.record(signal.ref, signal.kind, signal.at, signal.submitter);
      this.markFlowDirty();
    }
    const element = signal.element;
    const label = element.text === null ? '' : ` «${shorten(element.text, 80)}»`;
    this.recordActivity({
      category: 'frontend',
      title:
        signal.kind === 'submit'
          ? `Envío de formulario ${element.tag}${label}`
          : `Clic en ${element.tag}${label}`,
      detail: describeElement(element),
    });
    if (!this.state.connected || !this.state.inspectionEnabled) return;
    void this.openInspection(signal);
  }

  private revealHoverCode(signal: InspectorRevealSignal): void {
    if (!this.state.connected || !this.state.inspectionEnabled) return;
    const parsed = CODE_LOCATION_REQUEST_SCHEMA.safeParse({
      path: signal.path,
      line: signal.line,
      endLine: signal.endLine,
    });
    if (!parsed.success) return;
    const location = this.options.revealCode(parsed.data);
    if (location === null) {
      this.log.debug('La línea del tooltip no está dentro del proyecto abierto', {
        path: signal.path,
      });
    }
  }

  private onHoverSignal(signal: InspectorHoverSignal): void {
    if (!this.state.connected || !this.state.inspectionEnabled) return;
    this.hoverPending = signal;
    if (this.hoverResolving) return;
    void this.drainHoverSignals();
  }

  private async drainHoverSignals(): Promise<void> {
    this.hoverResolving = true;
    try {
      while (this.hoverPending !== null) {
        const signal = this.hoverPending;
        this.hoverPending = null;
        await this.inspectHover(signal);
      }
    } finally {
      this.hoverResolving = false;
    }
  }

  private async openInspection(
    signal: InspectorClickSignal,
    resolved?: ClickResolution,
    source: 'page' | 'code' = 'page',
  ): Promise<void> {
    if (this.hostWindow() === null) return;
    this.cancelInspection();

    const sequence = ++this.inspectionSequence;
    const now = Date.now();
    const card: InspectionCard = {
      id: `inspection-${String(now)}-${String(sequence)}`,
      status: 'resolving',
      createdAt: now,
      element: signal.element,
      elementInfo: null,
      handler: null,
      requests: [],
      selectedRequestId: null,
      endpoint: null,
      backend: null,
      queries: [],
      execution: null,
      evidence: [],
      level: 'N0',
      note: null,
    };
    const session: InspectionSession = {
      id: card.id,
      source,
      clickedAt: now,
      card,
      requests: new Map(),
      initiators: new Map(),
      selectedByUser: false,
      executions: this.runtime?.recentSince(now - INSPECTION_LEEWAY_MS) ?? [],
      sqlObservations: this.runtime?.recentSqlSince(now - INSPECTION_LEEWAY_MS) ?? [],
      timer: null,
      routeLookupPending: false,
    };
    this.inspectionSession = session;
    this.seedBackgroundRequests(session);
    this.updatePanel(card);

    session.timer = setTimeout(() => {
      this.finalizeInspection(session);
    }, INSPECTION_WINDOW_MS);

    let handler: InspectionHandler | null = null;
    try {
      const clickResolution = resolved ?? (await this.inspector?.resolveClick(signal));
      handler = clickResolution?.handler ?? null;
      if (clickResolution?.elementInfo != null) {
        card.elementInfo = clickResolution.elementInfo;
      }
    } catch (error) {
      this.log.debug('No se pudo resolver el manejador del clic', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    if (this.inspectionSession !== session) return;
    if (handler !== null) {
      card.handler = handler;
      for (const item of card.requests) {
        item.correlation = this.requestCorrelation(session.initiators.get(item.id), handler);
      }
      addEvidence(card, 'RUNTIME');
      if (card.status !== 'done') {
        card.status = 'listening';
      }
      this.autoSelect(session);
    }
    this.tryAttachExecution(session);
    this.updatePanel(card);
  }

  private finalizeInspection(session: InspectionSession): void {
    session.timer = null;
    if (this.inspectionSession !== session) return;
    const card = session.card;
    card.status = 'done';
    this.autoSelect(session);
    this.tryAttachExecution(session);
    this.updatePanel(card);
  }

  private async inspectHover(signal: InspectorHoverSignal): Promise<void> {
    const inspector = this.inspector;
    if (inspector === null || this.hoverTipFrozen) return;
    const generation = this.hoverSequence;
    const mode = this.inspectionMode;
    const withHandler = mode !== 'html';
    const withRuntime =
      withHandler || this.preferences.provenanceActivation === 'always' || this.shiftHeld;
    const cacheKey = `${signal.ref?.key ?? ''}\u0000${mode}\u0000${String(withRuntime)}`;
    const cached = this.hoverResolutionCache;
    let resolution: HoverResolution | null = null;
    if (
      cached !== null &&
      cacheKey !== '' &&
      cached.key === cacheKey &&
      cached.mode === mode &&
      cached.rawText === signal.rawText &&
      Date.now() - cached.at < HOVER_RESOLUTION_TTL_MS
    ) {
      const rect =
        signal.rect !== null && (signal.rect.width > 0 || signal.rect.height > 0)
          ? signal.rect
          : cached.value.element.rect;
      resolution = {
        ...cached.value,
        element: { ...cached.value.element, ref: signal.ref, rect },
      };
    } else {
      try {
        resolution = await inspector.resolveHover(signal, withHandler, withRuntime);
      } catch (error) {
        this.log.debug('No se pudo inspeccionar el elemento bajo el mouse', {
          message: error instanceof Error ? error.message : String(error),
        });
      }
      if (resolution !== null && cacheKey !== '') {
        this.hoverResolutionCache = {
          key: cacheKey,
          mode,
          rawText: signal.rawText ?? undefined,
          at: Date.now(),
          value: resolution,
        };
      }
    }
    if (generation !== this.hoverSequence) return;
    if (resolution === null) {
      inspector.showTooltip(this.fallbackHoverTip(signal, mode));
      return;
    }
    try {
      this.syncHoverProvenance(signal, resolution);
    } catch (error) {
      this.log.debug('No se pudo sincronizar la procedencia cromática', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
    let tip: HoverTipData;
    let resolved = false;
    try {
      tip = this.buildHoverTip(mode, signal, resolution);
      resolved = true;
    } catch (error) {
      this.log.error('No se pudo construir la información del modo de inspección', {
        mode,
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : null,
      });
      tip = this.fallbackHoverTip(signal, mode);
      tip.footer = 'No se pudo resolver la procedencia; revisa el registro.';
    }
    inspector.showTooltip(tip);
    // El mapa acumula procedencia con cualquier hover: el modo solo limita lo que
    // enseñan el tooltip y el panel (ADR-070), no la evidencia del grafo. En modo
    // html no se resuelve la procedencia de página, pero el texto y los dataValues
    // ya leídos bastan para que el respaldo por contenido enlace la celda con su
    // petición; sin esto, «Ver interacciones» no alcanza el SQL de un elemento
    // hovered en HTML/CSS (el modo por defecto).
    if (resolved) {
      this.recordRuntimeResolution(resolution.element, resolution.handler, false);
    }
  }

  private syncHoverProvenance(signal: InspectorHoverSignal, resolution: HoverResolution): void {
    const inspector = this.inspector;
    if (inspector === null) return;
    const element = resolution.element;
    const provenance = this.hoverProvenance(element);
    const runtime = element.runtime;
    const rawText = signal.rawText ?? element.text ?? '';
    const textNodes = signal.textNodes ?? [];
    const intervals: ProvenanceInterval[] = [];

    for (const entry of runtime?.data ?? []) {
      if (entry.value === '' || entry.kind === 'object') continue;
      const requestInfo =
        runtime?.requests.find((request) => request.key === entry.requestKey) ?? null;
      const request = requestInfo === null ? null : this.findRuntimeRequest(requestInfo);
      const notes = [
        entry.confidence === 'direct' ? 'Identidad del objeto JSON' : 'Asociación por contenido',
      ];
      if (request === null) notes.push('Petición no disponible en el búfer');
      if (runtime?.note !== null && runtime?.note !== undefined) notes.push(runtime.note);
      addProvenanceOccurrences(intervals, rawText, entry.value, {
        kind: 'json',
        label: 'JSON',
        confidence: entry.confidence,
        note: notes.join(' · '),
        priority: entry.confidence === 'direct' ? 40 : 20,
        source: `runtime:${entry.requestKey}:${entry.jsonPath}`,
      });
    }

    for (const match of provenance.matches) {
      if (match.value === '') continue;
      const confidence = jsonMatchConfidence(match);
      const notes = [`JSON · ${match.jsonPath}`];
      if (match.bodyTruncated) notes.push('Cuerpo truncado');
      addProvenanceOccurrences(intervals, rawText, match.value, {
        kind: 'json',
        label: 'JSON',
        confidence,
        note: notes.join(' · '),
        priority: confidence === 'direct' ? 30 : 10,
        source: `match:${match.requestId}:${match.origin}:${match.jsonPath}`,
      });
    }

    for (const prop of element.textProps) {
      addProvenanceOccurrences(intervals, rawText, prop.value, {
        kind: 'frontend',
        label: 'Frontend',
        confidence: 'heuristic',
        note: `Coincidencia con ${prop.component}.${prop.key}`,
        priority: 5,
        source: 'frontend',
      });
    }

    const frontendEvidence =
      element.textProps.length > 0 ||
      element.dataValues.length > 0 ||
      element.reactComponents.length > 0 ||
      element.vueComponents.length > 0 ||
      (runtime?.render !== null && runtime?.render !== undefined);
    const resolved = resolveProvenanceIntervals(rawText, intervals, frontendEvidence);
    inspector.applyProvenance(provenanceSegmentsFromText(rawText, textNodes, resolved));
    this.rememberProvenanceValues([
      ...this.runtimeProvenanceValues(runtime),
      ...provenance.matches.map((match): ProvenanceValue => ({
        value: match.value,
        kind: 'json',
        label: 'JSON',
        confidence: jsonMatchConfidence(match),
        requestKey: match.requestId,
        jsonPath: match.jsonPath,
        note: match.bodyTruncated
          ? 'Coincidencia por contenido · cuerpo truncado'
          : 'Coincidencia por contenido',
      })),
    ]);
  }

  private runtimeProvenanceValues(runtime: RuntimeProvenance | null): ProvenanceValue[] {
    if (runtime === null) return [];
    return buildProvenanceValues(runtime).map((value) => {
      const info = runtime.requests.find((request) => request.key === value.requestKey) ?? null;
      const request = info === null ? null : this.findRuntimeRequest(info);
      const notes = [value.note ?? 'Procedencia JSON'];
      if (request === null) notes.push('Petición no disponible en el búfer');
      return {
        ...value,
        requestKey: request?.id ?? null,
        note: notes.join(' · '),
      };
    });
  }

  private rememberProvenanceValues(values: readonly ProvenanceValue[]): void {
    let changed = false;
    for (const value of values) {
      if (value.value === '') continue;
      const key = [value.value, value.kind, value.requestKey ?? '', value.jsonPath ?? ''].join(
        '\u0000',
      );
      const globalValue: ProvenanceValue = {
        ...value,
        confidence: 'heuristic',
        note:
          value.confidence === 'direct'
            ? 'Coincidencia global por contenido; la identidad directa se limita al elemento inspeccionado'
            : value.note,
      };
      const existing = this.provenanceValues.get(key);
      if (
        existing !== undefined &&
        existing.kind === globalValue.kind &&
        existing.label === globalValue.label &&
        existing.note === globalValue.note
      ) {
        continue;
      }
      this.provenanceValues.set(key, globalValue);
      changed = true;
    }
    if (changed) this.syncProvenanceView();
  }

  private clearProvenanceValues(): void {
    this.provenanceValues.clear();
    this.jsonProvenanceValues.clear();
    this.jsonProvenanceDirty = true;
    this.inspector?.clearProvenance();
  }

  private recordRuntimeResolution(
    element: HoverElementInfo,
    handler: InspectionHandler | null,
    auto: boolean,
  ): void {
    const ref = element.ref;
    if (ref === null) return;
    try {
      if (!this.state.connected || !this.state.inspectionEnabled) return;
      const handlerChanged =
        handler === null
          ? false
          : this.runtimeHandlers.record({
              element: ref,
              event: handler.event,
              name: handler.name,
              url: handler.url,
              line: handler.line,
              column: handler.column,
              source: handler.source,
              profile: handler.profile,
              note: handler.note,
              at: Date.now(),
            });
      if (auto) {
        // El barrido automático solo registra manejadores: buscar coincidencias
        // de texto en todas las respuestas por cada control bloquea el proceso
        // principal justo cuando el usuario interactúa.
        if (handlerChanged) this.markFlowDirty();
        return;
      }
      const provenance = this.hoverProvenance(element);
      const runtime = provenance.runtime;
      const request = provenance.request;
      const route = provenance.route;
      if (runtime === null && request === null && route === null) {
        if (handlerChanged) {
          this.markFlowDirty();
          this.log.debug('Manejador resuelto registrado para el mapa', {
            element: ref.text === null ? ref.tag : ref.text.slice(0, 60),
            handler: handler?.name ?? null,
            auto,
          });
        }
        return;
      }
      const requestInfo = runtime?.requestInfo ?? null;
      // Identidad (direct) solo si la procedencia de página mapeó una petición
      // capturada real. Si la petición usada viene del respaldo por contenido, el
      // enlace es heurístico aunque la página haya etiquetado datos por identidad.
      const identity = runtime !== null && runtime.request !== null;
      const render = runtime?.render ?? element.runtime?.renderSources[0] ?? null;
      const entry = identity ? (runtime?.data ?? runtime?.entries[0] ?? null) : null;
      const match = provenance.matches[0] ?? null;
      const basis: RuntimeLinkBasis = identity
        ? 'identity'
        : request !== null || match !== null
          ? 'content'
          : 'render';
      const method = request?.method ?? requestInfo?.method ?? route?.method ?? null;
      const requestPath = request?.path ?? requestInfo?.path ?? route?.path ?? null;
      const changed = this.runtimeLinks.record({
        element: ref,
        requestId: request?.id ?? null,
        method,
        path: requestPath,
        route:
          route === null
            ? null
            : {
                method: route.method,
                path: route.path,
                file: route.file,
                routeLine: route.routeLine,
              },
        basis,
        component: render?.component ?? element.runtime?.functions[0]?.name ?? null,
        file: runtime?.renderFile ?? render?.file ?? runtime?.renderSymbol?.file ?? null,
        line: render?.line ?? runtime?.renderSymbol?.line ?? null,
        code: render?.code ?? null,
        dataPath: entry?.path ?? match?.jsonPath ?? null,
        value: entry?.value ?? match?.value ?? null,
        at: Date.now(),
      });
      if (!changed && !handlerChanged) return;
      this.markFlowDirty();
      this.log.debug('Cadena de procedencia registrada para el mapa', {
        element: ref.text === null ? ref.tag : ref.text.slice(0, 60),
        auto,
        basis,
        request: method === null ? null : `${method} ${requestPath ?? ''}`.trim(),
        component: render?.component ?? null,
        handler: handler?.name ?? null,
      });
    } catch (error) {
      this.log.debug('No se pudo registrar la procedencia del hover para el mapa', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private buildHoverTip(
    mode: InspectionMode,
    signal: InspectorHoverSignal,
    resolution: HoverResolution,
  ): HoverTipData {
    const element = resolution.element;
    const selector = elementSelectorLabel(element);
    const rect = element.rect.width > 0 || element.rect.height > 0 ? element.rect : signal.rect;
    const base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'> = {
      mode,
      modeLabel: INSPECTION_MODE_LABEL[mode],
      x: signal.x,
      y: signal.y,
      rect,
    };

    switch (mode) {
      case 'html':
        return this.buildHtmlHoverTip(base, element, selector);
      case 'frontend':
        return this.buildFrontendHoverTip(
          base,
          resolution,
          selector,
          this.hoverProvenance(element),
        );
      case 'backend':
        return this.buildBackendHoverTip(base, resolution, selector, this.hoverProvenance(element));
      case 'request':
        return this.buildRequestHoverTip(base, resolution, selector, this.hoverProvenance(element));
      case 'database':
        return this.buildDatabaseHoverTip(
          base,
          resolution,
          selector,
          this.hoverProvenance(element),
        );
      default:
        return this.fallbackHoverTip(signal, mode);
    }
  }

  private hoverProvenance(element: HoverElementInfo): HoverTextProvenance {
    const query = element.text;
    const count = this.buffer?.count ?? 0;
    const runtime = this.runtimeLink(element);
    // El respaldo por contenido solo se suprime cuando la procedencia de página ya
    // resolvió una petición capturada o una ruta. Si tiene datos pero no logró
    // mapearlos (la petición salió del búfer o no casa con el índice), el respaldo
    // numérico aún puede dibujar la cadena desde el texto del elemento; sin esto la
    // celda queda con un enlace muerto y «Ver interacciones» no alcanza su SQL.
    const runtimeResolved =
      runtime !== null && (runtime.request !== null || runtime.route !== null);
    const dataValues = runtimeResolved ? [] : element.dataValues.map((entry) => entry.value);
    const dataHints = runtimeResolved
      ? []
      : element.dataValues.map((entry) => ({
          value: entry.value,
          path: entry.path,
        }));
    const runtimeSignature =
      element.runtime === null
        ? ''
        : [
            element.runtime.render === null
              ? ''
              : `${element.runtime.render.file ?? ''}:${String(element.runtime.render.line ?? '')}`,
            element.runtime.data
              .map(
                (entry) =>
                  `${entry.requestKey}|${entry.path}|${entry.jsonPath}|${entry.value}|${entry.kind}`,
              )
              .join('\u0002'),
          ].join('\u0003');
    const key = `${query ?? ''}\u0000${String(count)}\u0000${runtimeSignature}\u0000${dataHints
      .map((hint) => `${hint.path}\u0002${hint.value}`)
      .join('\u0001')}`;
    const cached = this.hoverProvenanceCache.get(key);
    const now = Date.now();
    if (cached !== undefined && now - cached.at < 1200) {
      return cached.value;
    }

    const matches = runtimeResolved
      ? []
      : query === null && dataValues.length === 0
        ? []
        : findJsonTextMatches(this.buffer?.all() ?? [], query ?? '', 5, dataValues, dataHints);
    const first = matches[0];
    const matchRequest = first === undefined ? null : (this.buffer?.get(first.requestId) ?? null);
    const request = runtime?.request ?? matchRequest;
    const route =
      runtime?.route ??
      (request === null ? null : this.routes.match(request.method, stripQuery(request.path)));
    const value: HoverTextProvenance = {
      query,
      matches,
      request,
      route,
      database: runtime?.database ?? pickDatabaseHint(this.routes.databases(), route?.file ?? null),
      runtime,
    };
    this.log.debug('Procedencia del texto bajo el mouse', {
      text: query === null ? null : query.slice(0, 80),
      runtimeRender: runtime === null || runtime.render === null ? null : runtime.render.component,
      runtimeData: runtime === null ? 0 : runtime.entries.length,
      dataValues: dataValues.length,
      matches: matches.length,
      basis: first?.basis ?? null,
      request: request === null ? null : `${request.method} ${request.path}`,
      route: route === null ? null : `${route.file}:${String(route.line)}`,
      database: value.database === null ? null : value.database.database,
    });
    for (const [entryKey, entry] of this.hoverProvenanceCache) {
      if (now - entry.at >= 1200) this.hoverProvenanceCache.delete(entryKey);
    }
    this.hoverProvenanceCache.set(key, { at: now, value });
    return value;
  }

  private runtimeLink(element: HoverElementInfo): RuntimeLink | null {
    const runtime = element.runtime;
    if (runtime === null) return null;
    if (runtime.data.length === 0 && runtime.render === null && runtime.functions.length === 0) {
      return null;
    }
    const source = this.runtimeRenderContext(runtime.render, runtime.renderSources);
    const symbolBody = this.runtimeSymbolBody(runtime);
    const renderSymbol = this.runtimeRenderSymbol(runtime);
    const renderText = normalizedSourceText(source.snippet);
    const symbolText = normalizedSourceText(symbolBody);
    const scored = runtime.data
      .map((entry) => ({
        entry,
        score: this.runtimeDataScore(entry, element.text, renderText, symbolText),
      }))
      .sort((left, right) => right.score - left.score);
    const ranked = scored.map((item) => item.entry);
    const tied =
      scored.length > 1 &&
      scored[0] !== undefined &&
      scored[1] !== undefined &&
      scored[0].score === scored[1].score;
    const data = ranked[0] ?? null;
    const requestInfo =
      data === null
        ? null
        : (runtime.requests.find((entry) => entry.key === data.requestKey) ?? null);
    const request = requestInfo === null ? null : this.findRuntimeRequest(requestInfo);
    const method = request === null ? (requestInfo?.method ?? null) : request.method;
    const requestPath = request === null ? (requestInfo?.path ?? null) : stripQuery(request.path);
    const route =
      method === null || requestPath === null
        ? null
        : this.routes.match(method, stripQuery(requestPath));
    return {
      framework: runtime.framework,
      render: runtime.render,
      renderFile: source.file,
      renderLine: source.line,
      renderSymbol,
      functions: runtime.functions,
      data: data === null || data.kind === 'object' ? null : data,
      entries: ranked,
      requestInfo,
      request,
      route,
      database: pickDatabaseHint(this.routes.databases(), route?.file ?? null),
      note:
        runtime.note ??
        (tied
          ? 'Varios campos del componente coinciden con el texto; se muestran todas las alternativas.'
          : null),
    };
  }

  private runtimeSymbolBody(runtime: RuntimeProvenance): string | null {
    if (runtime.framework !== 'react') return null;
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const entry of runtime.functions) {
      if (seen.has(entry.name)) continue;
      seen.add(entry.name);
      const symbol = this.symbols.find(entry.name);
      if (symbol !== null) parts.push(symbol.body);
    }
    return parts.length > 0 ? parts.join('\n') : null;
  }

  private runtimeRenderSymbol(runtime: RuntimeProvenance): ComponentSymbol | null {
    if (runtime.framework !== 'react') return null;
    const primary = runtime.render?.component ?? runtime.functions[0]?.name ?? null;
    if (primary === null) return null;
    return this.symbols.find(primary);
  }

  private runtimeDataScore(
    entry: RuntimeDataInfo,
    text: string | null,
    renderSource: string,
    symbolSource: string,
  ): number {
    let score = entry.kind === 'number' ? 6 : entry.kind === 'text' ? 5 : 0;
    const leaf = /([A-Za-z_$][\w$]*)\s*\]?\s*$/.exec(entry.path)?.[1] ?? '';
    const normalizedLeaf = leaf.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (normalizedLeaf.length >= 3) {
      if (renderSource.includes(normalizedLeaf)) score += 1000;
      if (symbolSource.includes(normalizedLeaf)) score += 100;
    }
    if (text === null || text === '') return score;
    if (entry.value !== '' && text.toLowerCase().includes(entry.value.toLowerCase())) score += 4;
    const normalizedText = text.replace(/[^a-z0-9]/gi, '').toLowerCase();
    if (normalizedLeaf.length >= 3 && normalizedText.includes(normalizedLeaf)) score += 3;
    return score;
  }

  private runtimeRenderContext(
    render: RuntimeRenderInfo | null,
    sources: RuntimeRenderInfo[],
  ): { file: string | null; line: string | null; snippet: string | null } {
    const primary = this.readRuntimeSource(render);
    if (sources.length === 0) return primary;
    const snippets: string[] = [];
    const seen = new Set<string>();
    if (primary.snippet !== null) {
      snippets.push(primary.snippet);
      seen.add(`${render?.file ?? ''}\u0000${String(render?.line ?? '')}`);
    }
    for (const source of sources) {
      const key = `${source.file ?? ''}\u0000${String(source.line ?? '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const extra = this.readRuntimeSource(source);
      if (extra.snippet !== null) snippets.push(extra.snippet);
    }
    return {
      file: primary.file,
      line: primary.line,
      snippet: snippets.length > 0 ? snippets.join('\n') : null,
    };
  }

  private readRuntimeSource(render: RuntimeRenderInfo | null): {
    file: string | null;
    line: string | null;
    snippet: string | null;
  } {
    if (render === null) return { file: null, line: null, snippet: null };
    const code = render.code;
    if (render.file === null) {
      return { file: null, line: code, snippet: code };
    }
    const target = Math.max(1, render.line ?? 1);
    const key = `${render.file}\u0000${String(target)}\u0000${code ?? ''}`;
    const cached = this.runtimeSourceCache.get(key);
    const now = Date.now();
    if (cached !== undefined && now - cached.at < 5000) {
      return cached.value;
    }
    let file = this.resolveRuntimeFile(render.file);
    let line = code;
    let snippet = code;
    const root = this.options.getWorkspaceRoot();
    if (file !== null && root !== null) {
      try {
        const block = readCodeBlock(root, file, Math.max(1, target - 1), target + 2, {
          maxLines: 4,
        });
        const parts = block.lines.map((entry) => entry.text);
        const targetIndex = block.lines.findIndex((entry) => entry.line === target);
        const targetLine =
          targetIndex === -1
            ? null
            : (block.lines[targetIndex]?.text.replace(/\s+/g, ' ').trim() ?? null);
        if (code !== null) {
          if (
            targetLine !== null &&
            normalizedSourceText(targetLine) === normalizedSourceText(code)
          ) {
            line = code;
            if (parts.length > 0) snippet = parts.join('\n');
          } else {
            // The workspace file is a different copy than the module that runs.
            file = null;
            line = code;
            snippet = code;
          }
        } else {
          line = targetLine;
          if (parts.length > 0) snippet = parts.join('\n');
        }
      } catch {
        if (code !== null) {
          file = null;
          line = code;
          snippet = code;
        } else {
          file = null;
          line = null;
          snippet = null;
        }
      }
    }
    const value = { file, line, snippet };
    this.runtimeSourceCache.set(key, { at: now, value });
    if (this.runtimeSourceCache.size > 64) {
      const oldest = this.runtimeSourceCache.keys().next().value;
      if (oldest !== undefined) this.runtimeSourceCache.delete(oldest);
    }
    return value;
  }

  private resolveRuntimeFile(url: string): string | null {
    const cached = this.runtimeFileCache.get(url);
    if (cached !== undefined) return cached;
    const root = this.options.getWorkspaceRoot();
    const result = root === null ? null : this.probeRuntimeFile(url, root);
    this.runtimeFileCache.set(url, result);
    return result;
  }

  private probeRuntimeFile(url: string, root: string): string | null {
    if (url.startsWith('file:')) {
      const direct = this.relativeFramePath(url);
      if (direct !== null) return direct;
    }
    let withoutQuery = url;
    const scheme = /^[a-z][a-z0-9+.-]*:\/\/+/i.exec(withoutQuery);
    if (scheme !== null && !/^https?:/i.test(withoutQuery)) {
      withoutQuery = withoutQuery.slice(scheme[0].length);
    }
    let pathname: string;
    try {
      pathname = new URL(url).pathname;
    } catch {
      pathname = withoutQuery.split(/[?#]/)[0] ?? withoutQuery;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      decoded = pathname;
    }
    decoded = decoded.replace(/\\/g, '/');
    const fsMarker = decoded.indexOf('/@fs/');
    if (fsMarker !== -1) {
      let absolute = decoded.slice(fsMarker + 4);
      if (/^\/[a-zA-Z]:\//.test(absolute)) absolute = absolute.slice(1);
      const relative = this.relativeFilePath(absolute);
      if (relative !== null) return relative;
      decoded = absolute;
    }
    const segments = decoded.split('/').filter((segment) => segment !== '' && segment !== '.');
    if (segments.length === 0) return null;
    if (segments.some((segment) => segment === '..')) return null;
    let scope: RootScope;
    try {
      scope = createRootScope(root);
    } catch {
      return null;
    }
    const prefixes = runtimeSourcePrefixes();
    for (let start = 0; start < segments.length; start += 1) {
      const suffix = segments.slice(start).join('/');
      for (const prefix of prefixes) {
        const candidate = `${prefix}${suffix}`;
        try {
          scope.resolve(candidate);
          return candidate;
        } catch {
          continue;
        }
      }
    }
    return null;
  }

  private findRuntimeRequest(info: RuntimeRequestInfo): CapturedRequest | null {
    const requests = this.buffer?.all();
    if (requests === undefined) return null;
    const method = info.method.toUpperCase();
    const path = stripQuery(info.path);
    let best: CapturedRequest | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const request of requests) {
      if (request.method.toUpperCase() !== method) continue;
      if (stripQuery(request.path) !== path) continue;
      const delta = Math.abs(request.wallStartedAt - info.startedAt);
      if (delta < bestDelta) {
        best = request;
        bestDelta = delta;
      }
    }
    return best;
  }

  private hoverBackendSource(route: StaticRoute): BackendSource {
    const key = `${route.file}\u0000${String(route.line)}\u0000${String(route.endLine)}`;
    const cached = this.hoverBackendCodeCache.get(key);
    const now = Date.now();
    if (cached !== undefined && now - cached.at < 5000) {
      return cached.value;
    }
    const value = this.readBackendSource(route);
    this.hoverBackendCodeCache.set(key, { at: now, value });
    if (this.hoverBackendCodeCache.size > 24) {
      const oldest = this.hoverBackendCodeCache.keys().next().value;
      if (oldest !== undefined) this.hoverBackendCodeCache.delete(oldest);
    }
    return value;
  }

  private buildHtmlHoverTip(
    base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'>,
    element: HoverElementInfo,
    selector: string,
  ): HoverTipData {
    const rows: HoverTipRow[] = [];
    for (const group of elementStyleGroups(element.styles)) {
      rows.push({ label: group.label, value: group.value });
    }
    const attributes = element.attributes
      .map((attribute) => `${attribute.name}="${attribute.value}"`)
      .join(' ');
    if (attributes !== '') rows.push({ label: 'Atributos', value: attributes });
    if (element.text !== null) rows.push({ label: 'Texto', value: element.text });

    return {
      ...base,
      title: selector,
      subtitle: elementSizeLabel(element),
      rows: this.prepareHoverRows(rows),
      code: null,
      footer: 'Clic: tarjeta completa · Esc: cerrar',
    };
  }

  private buildFrontendHoverTip(
    base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'>,
    resolution: HoverResolution,
    selector: string,
    provenance: HoverTextProvenance,
  ): HoverTipData {
    const element = resolution.element;
    const handler = resolution.handler;
    const rows: HoverTipRow[] = [];
    const request = provenance.request;
    const match = provenance.matches[0] ?? null;
    const link = provenance.runtime;
    const runtimeData = link !== null && link.entries.length > 0;

    if (element.text !== null) {
      rows.push({ label: 'Texto', value: element.text, tone: 'normal' });
    }
    if (element.form !== null) {
      rows.push({
        label: 'Formulario',
        value: `${element.form.method} ${element.form.action === '' ? '(sin action)' : element.form.action}`,
        tone: 'normal',
      });
    }
    if (element.link !== null) {
      rows.push({ label: 'Enlace', value: element.link, tone: 'normal' });
    }
    if (link !== null) {
      rows.push(...this.runtimeOriginRows(link));
    }
    const staticCandidate =
      request === null && match === null && (link === null || link.requestInfo === null)
        ? this.staticRequests(resolution)[0]
        : undefined;
    if (staticCandidate !== undefined) {
      rows.push({
        label: 'Petición',
        value: `${staticCandidate.method} ${staticCandidate.path}`,
        tone: 'normal',
      });
    }
    const frames =
      link === null || link.requestInfo === null ? (request?.initiator?.frames ?? []) : [];
    if (frames.length > 0) {
      const lines = frames.map(
        (frame) =>
          `${frame.functionName ?? 'anónima'} · ${shortFunctionSource(frame.url)}:${String(
            frame.line,
          )}`,
      );
      rows.push({ label: 'Funciones', value: lines.join('\n'), tone: 'ok' });
    }
    for (const prop of element.textProps) {
      rows.push({
        label: prop.framework === 'react' ? 'React' : 'Vue',
        value: `${prop.component} · ${prop.key} = "${prop.value}"${prop.partial ? ' (parcial)' : ''}`,
        tone: 'ok',
      });
    }
    const framework =
      element.reactComponents.length > 0
        ? 'React'
        : element.vueComponents.length > 0
          ? 'Vue'
          : null;
    const components = framework === 'React' ? element.reactComponents : element.vueComponents;
    if (framework !== null && components.length > 0) {
      rows.push({ label: 'Cadena', value: components.join(' › '), tone: 'dim' });
    }
    if (match !== null) {
      rows.push({
        label: 'JSON',
        value: `${match.jsonPath} · ${match.origin === 'response' ? 'respuesta' : 'enviado'}${jsonMatchNote(
          match,
        )}`,
        tone: 'ok',
      });
      rows.push(...this.provenanceDataRows(element, match));
      if (request !== null) {
        rows.push({
          label: 'Petición',
          value: `${request.method} ${request.path} · ${observedStatusLabel(request)}`,
          tone: 'dim',
        });
      }
    } else if (!runtimeData && (provenance.query !== null || element.dataValues.length > 0)) {
      rows.push({
        label: 'JSON',
        value:
          element.dataValues.length > 0
            ? 'sin cuerpo capturado que contenga los datos del componente'
            : 'sin coincidencia en cuerpos capturados (máscara, recorte o no JSON)',
        tone: 'dim',
      });
      for (const dataValue of element.dataValues) {
        rows.push({
          label: 'Dato',
          value: `${dataValue.component} · ${dataValue.path} = "${dataValue.value}"`,
          tone: 'dim',
        });
      }
    }
    if (handler !== null) {
      const handlerName = handlerLabel(handler.name, handler.profile);
      const handlerTags = handlerProfileTags(handler.profile);
      rows.push({
        label: 'Handler',
        value: `${handler.event} → ${handlerName}${
          handlerTags.length === 0 ? '' : ` · ${handlerTags.join(' · ')}`
        } · ${HANDLER_SOURCE_LABEL[handler.source]}`,
        tone: 'ok',
      });
      const location =
        handler.url !== null
          ? `${handler.url}:${String(handler.line ?? 0)}${
              handler.column !== null ? `:${String(handler.column)}` : ''
            }`
          : (handler.note ?? 'sin ubicación en el código');
      rows.push({ label: 'Ubicación', value: location });
    }
    if (resolution.listeners.length > 0) {
      rows.push({ label: 'Eventos', value: resolution.listeners.join(', ') });
    }
    rows.push({ label: 'Elemento', value: selector });

    return {
      ...base,
      title:
        element.text !== null && element.text !== ''
          ? `"${element.text}"`
          : handler !== null
            ? `${handler.event} → ${handlerLabel(handler.name, handler.profile)}`
            : staticCandidate !== undefined
              ? `${staticCandidate.method} ${staticCandidate.path}`
              : selector,
      subtitle: `${elementSizeLabel(element)}${match !== null || link !== null ? ' · OBSERVADO' : ''}`,
      rows: this.prepareHoverRows(rows),
      code: handler === null ? null : toHoverCode(handler.code),
      footer:
        link !== null && link.requestInfo !== null
          ? 'Cadena verificada en ejecución: función de render → dato → petición.'
          : link !== null
            ? 'Render verificado en ejecución; sin petición enlazada por identidad.'
            : request !== null
              ? match?.basis === 'data'
                ? 'Petición correlacionada con los datos crudos que recibe el componente.'
                : match?.approximate
                  ? 'Coincidencia aproximada por valor: el texto formateado no aparece literal en el JSON; la cadena muestra la petición que contiene ese dato.'
                  : 'Funciones = pila que originó la petición que devolvió el texto.'
              : (handler?.note ?? 'Clic: tarjeta completa · Esc: cerrar'),
    };
  }

  private buildBackendHoverTip(
    base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'>,
    resolution: HoverResolution,
    selector: string,
    provenance: HoverTextProvenance,
  ): HoverTipData {
    const rows: HoverTipRow[] = [];
    const request = provenance.request;
    const route = provenance.route;
    const match = provenance.matches[0] ?? null;
    const link = provenance.runtime;

    if (link !== null && link.requestInfo !== null) {
      rows.push(...this.runtimeRouteRows(link));
      const source = link.route === null ? null : this.hoverBackendSource(link.route);
      if (source?.note !== null && source?.note !== undefined) {
        rows.push({ label: 'Código', value: source.note, tone: 'warn' });
      }
      const title =
        link.route?.handlerName ?? `${link.requestInfo.method} ${link.requestInfo.path}`;
      return {
        ...base,
        title,
        subtitle: `${selector} · OBSERVADO`,
        rows: this.prepareHoverRows(rows),
        code: source === null ? null : toHoverCode(source.code),
        footer: 'Función frontend y petición enlazadas por identidad en ejecución.',
      };
    }

    if (match !== null) {
      if (request !== null) {
        rows.push({
          label: 'Petición',
          value: `${request.method} ${request.path}`,
          tone: 'normal',
        });
        rows.push({ label: 'Observada', value: observedStatusLabel(request), tone: 'ok' });
      }
      if (route !== null) {
        rows.push({
          label: 'Backend',
          value: `${route.handlerName ?? 'sin resolver'} · ${route.file}:${String(route.line)}`,
          tone: 'ok',
        });
        rows.push({
          label: 'Líneas',
          value: `${String(route.line)}–${String(route.endLine)} · ${route.framework}`,
          tone: 'dim',
        });
        if (route.note !== null) rows.push({ label: 'Nota', value: route.note, tone: 'warn' });
      } else {
        rows.push({
          label: 'Backend',
          value: 'sin ruta estática para la petición observada',
          tone: 'dim',
        });
      }
      const source = route === null ? null : this.hoverBackendSource(route);
      if (source?.note !== null && source?.note !== undefined) {
        rows.push({ label: 'Código', value: source.note, tone: 'warn' });
      }
      const title =
        route?.handlerName ?? (request !== null ? `${request.method} ${request.path}` : 'Backend');
      return {
        ...base,
        title,
        subtitle: `${selector} · OBSERVADO`,
        rows: this.prepareHoverRows(rows),
        code: source === null ? null : toHoverCode(source.code),
        footer:
          match.basis === 'data'
            ? 'Ruta de la petición cuyos datos coinciden con el componente.'
            : 'Ruta de la petición que devolvió el texto.',
      };
    }

    const candidates = this.staticRequests(resolution);
    let title = 'Sin petición detectada';
    if (candidates.length === 0) {
      rows.push({
        label: 'Origen',
        value: 'sin petición observada ni fetch/axios/XHR/form/href estático',
        tone: 'dim',
      });
    }
    candidates.forEach((candidate, index) => {
      const matchedRoute = this.routes.match(candidate.method, stripQuery(candidate.path));
      if (index === 0) title = `${candidate.method} ${candidate.path}`;
      rows.push({
        label: index === 0 ? 'Petición' : `Opción ${String(index + 1)}`,
        value: `${candidate.method} ${candidate.path}`,
        tone: index === 0 ? 'normal' : 'dim',
      });
      if (matchedRoute !== null) {
        rows.push({
          label: 'Ruta',
          value: `${matchedRoute.handlerName ?? 'sin resolver'} · ${matchedRoute.file}:${String(
            matchedRoute.line,
          )}`,
          tone: 'ok',
        });
        rows.push({
          label: 'Framework',
          value: `${matchedRoute.framework} · líneas ${String(matchedRoute.line)}–${String(
            matchedRoute.endLine,
          )}`,
          tone: 'dim',
        });
        if (matchedRoute.note !== null) {
          rows.push({ label: 'Nota', value: matchedRoute.note, tone: 'warn' });
        }
      } else {
        rows.push({ label: 'Ruta', value: 'sin ruta estática en el proyecto', tone: 'dim' });
      }
    });

    return {
      ...base,
      title,
      subtitle: `${selector} · ESTÁTICO`,
      rows: this.prepareHoverRows(rows),
      code: null,
      footer: 'Datos estáticos del código · no ejecutado',
    };
  }

  private buildRequestHoverTip(
    base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'>,
    resolution: HoverResolution,
    selector: string,
    provenance: HoverTextProvenance,
  ): HoverTipData {
    const rows: HoverTipRow[] = [];
    const request = provenance.request;
    const match = provenance.matches[0] ?? null;
    const link = provenance.runtime;

    if (link !== null && link.entries.length > 0) {
      rows.push(...this.runtimeJsonRows(link));
      let code: HoverTipCode | null = null;
      if (link.request !== null && provenance.query !== null) {
        const local = findJsonTextMatches([link.request], provenance.query, 1, [], [])[0];
        if (local !== undefined) code = jsonParentCode(local, link.request);
      }
      const title =
        link.requestInfo !== null
          ? `${link.requestInfo.method} ${link.requestInfo.path}`
          : link.data !== null
            ? link.data.jsonPath
            : selector;
      return {
        ...base,
        title,
        subtitle: `${selector} · OBSERVADO`,
        rows: this.prepareHoverRows(rows),
        code,
        footer:
          link.data === null
            ? 'Respuesta enlazada por identidad; el texto no coincide con un campo del JSON.'
            : 'Camino exacto del dato en la respuesta enlazada por identidad en ejecución.',
      };
    }

    if (match !== null) {
      if (provenance.query !== null) {
        rows.push({ label: 'Texto', value: provenance.query, tone: 'normal' });
      }
      rows.push({
        label: 'JSON',
        value: `${match.jsonPath} · ${match.origin === 'response' ? 'respuesta' : 'enviado'}${jsonMatchNote(
          match,
        )}`,
        tone: 'ok',
      });
      rows.push({
        label: 'Objeto',
        value: `${match.parentPath}${match.key !== null ? ` · clave ${match.key}` : ''}`,
        tone: 'dim',
      });
      rows.push(...this.provenanceDataRows(resolution.element, match));
      if (request !== null) {
        rows.push({ label: 'Petición', value: `${request.method} ${request.path}` });
        rows.push({
          label: 'Observada',
          value: observedStatusLabel(request),
          tone: request.outcome === 'failed' || (request.statusCode ?? 0) >= 500 ? 'warn' : 'ok',
        });
      }
      for (const extra of provenance.matches.slice(1)) {
        rows.push({
          label: 'También',
          value: `${extra.jsonPath} = "${extra.value}"${jsonMatchNote(extra)}`,
          tone: 'dim',
        });
      }
      const code = jsonParentCode(match, request);
      return {
        ...base,
        title: request !== null ? `${request.method} ${request.path}` : `${match.jsonPath}`,
        subtitle: `${selector} · OBSERVADO`,
        rows: this.prepareHoverRows(rows),
        code,
        footer:
          match.basis === 'data'
            ? 'Objeto correlacionado por los valores crudos que recibe el componente.'
            : match.approximate
              ? 'Coincidencia aproximada por valor: el formato en pantalla difiere del JSON.'
              : 'Objeto contenedor del texto en el JSON capturado.',
      };
    }

    const candidates = this.staticRequests(resolution);
    let title = 'Sin petición detectada';
    if (provenance.query !== null) {
      rows.push({
        label: 'JSON',
        value: 'sin coincidencia en cuerpos capturados (máscara, recorte o no JSON)',
        tone: 'dim',
      });
    }
    if (candidates.length === 0) {
      rows.push({
        label: 'Petición',
        value: 'sin petición estática en el manejador',
        tone: 'dim',
      });
    }
    candidates.forEach((candidate, index) => {
      const path = stripQuery(candidate.path);
      const observed = this.lastObservedRequest(candidate.method, path);
      if (index === 0) {
        title = `${candidate.method} ${candidate.path}`;
        rows.push({ label: 'Método', value: candidate.method });
        rows.push({ label: 'Destino', value: candidate.url });
      } else {
        rows.push({
          label: `Opción ${String(index + 1)}`,
          value: `${candidate.method} ${candidate.path}`,
          tone: 'dim',
        });
      }
      rows.push({
        label: 'Origen',
        value: `${candidate.source}${candidate.detail !== null ? ` · ${candidate.detail}` : ''}`,
      });
      if (observed !== null) {
        rows.push({
          label: 'Observada',
          value: observedStatusLabel(observed),
          tone: observed.outcome === 'failed' || (observed.statusCode ?? 0) >= 500 ? 'warn' : 'ok',
        });
      } else {
        rows.push({ label: 'Observada', value: 'sin ejecución registrada', tone: 'dim' });
      }
    });

    return {
      ...base,
      title,
      subtitle: `${selector} · ${candidates.length > 0 ? 'ESTÁTICO' : 'SIN PETICIÓN'}`,
      rows: this.prepareHoverRows(rows),
      code: null,
      footer: 'Observada = petición capturada por el navegador.',
    };
  }

  private buildDatabaseHoverTip(
    base: Pick<HoverTipData, 'mode' | 'modeLabel' | 'x' | 'y' | 'rect'>,
    resolution: HoverResolution,
    selector: string,
    provenance: HoverTextProvenance,
  ): HoverTipData {
    const routes = this.sqlRoutes(resolution, provenance);
    const rows: HoverTipRow[] = [];
    const primaryRoute = routes[0] ?? null;
    if (primaryRoute === null) {
      rows.push({
        label: 'Asociación',
        value: 'sin SQL asociado a este elemento: no hay ruta backend resuelta',
        tone: 'dim',
      });
      return {
        ...base,
        title: 'Sin SQL asociado',
        subtitle: `${selector} · SIN ASOCIACIÓN`,
        rows: this.prepareHoverRows(rows),
        code: null,
        footer:
          'El modo SQL solo muestra consultas asociadas al elemento por su ruta backend; sin ruta no se vuelca SQL de otras peticiones.',
      };
    }

    const entries = this.associatedSql(routes);
    const codeEntry = entries.find((entry) => entry.query.status === 'observed') ?? entries[0];
    const link = provenance.runtime;
    const requestLabel = link === null ? null : runtimeRequestLabel(link);
    const association =
      requestLabel !== null
        ? requestLabel.value
        : provenance.request !== null
          ? `${provenance.request.method} ${provenance.request.path}`
          : null;
    rows.push({
      label: 'Asociación',
      value: `${association === null ? '' : `${association} → `}${routes
        .map(
          (route) =>
            `${route.method.toUpperCase()} ${route.path} · ${route.file}:${String(route.line)}`,
        )
        .join(' | ')}`,
      tone: 'dim',
    });

    const dialect = entries.find((entry) => entry.query.dialect !== null)?.query.dialect ?? null;
    if (provenance.database === null) {
      const engine = dialect === null ? null : DIALECT_ENGINE[dialect];
      rows.push({
        label: 'Base de datos',
        value:
          engine === null ? 'sin nombre detectado en el código' : `${engine} · nombre no declarado`,
        tone: engine === null ? 'dim' : 'ok',
      });
    } else {
      rows.push({
        label: 'Base de datos',
        value: databaseHintLabel(provenance.database),
        tone: 'ok',
      });
    }
    if (entries.length === 0) {
      rows.push({
        label: 'SQL',
        value: 'sin SQL estático ni observado en el manejador asociado',
        tone: 'dim',
      });
    }

    entries.forEach((entry, index) => {
      const query = entry.query;
      const suffix = entries.length > 1 ? ` ${String(index + 1)}` : '';
      const observed = query.status === 'observed';
      rows.push({
        label: `SQL${suffix}`,
        value: `${SQL_OPERATION_LABEL[query.operation]} · ${
          observed ? 'OBSERVADA' : 'ESTÁTICA · no ejecutada'
        }`,
        tone: observed ? 'ok' : 'dim',
      });
      if (query.sql !== null && entry !== codeEntry) {
        rows.push({ label: `Sentencia${suffix}`, value: query.sql, tone: 'normal' });
      }
      rows.push({
        label: `Sitio${suffix}`,
        value:
          query.line > 0
            ? `${entry.file}:${String(query.line)}${
                query.column > 0 ? `:${String(query.column)}` : ''
              }`
            : `${entry.file} · sin línea en la captura`,
        tone: 'dim',
      });
      if (entry.driver !== null) {
        rows.push({ label: `Driver${suffix}`, value: entry.driver, tone: 'normal' });
      }
      if (observed && query.observedAt !== null) {
        rows.push({
          label: `Ejecutada${suffix}`,
          value: `${formatClock(query.observedAt)}${
            entry.count > 1 ? ` · ${String(entry.count)} veces` : ''
          }`,
          tone: 'ok',
        });
      }
      if (entry.correlation !== null) {
        rows.push({
          label: `Correlación${suffix}`,
          value:
            entry.correlation === 'direct'
              ? 'directa · misma sentencia o línea SQL ejecutada en esta ruta'
              : 'heurística · archivo y línea dentro del manejador',
          tone: entry.correlation === 'direct' ? 'ok' : 'warn',
        });
      }
      if (query.tablesRead.length > 0) {
        rows.push({ label: `Lee${suffix}`, value: query.tablesRead.join(', '), tone: 'normal' });
      }
      if (query.tablesWritten.length > 0) {
        rows.push({
          label: `Escribe${suffix}`,
          value: query.tablesWritten.join(', '),
          tone: 'warn',
        });
      }
      if (query.columns.length > 0) {
        rows.push({
          label: `Columnas${suffix}`,
          value: query.columns
            .map(
              (column) =>
                `${column.table !== null ? `${column.table}.` : ''}${column.name} (${column.usage})`,
            )
            .join('\n'),
          tone: 'dim',
        });
      } else if (query.selectStar) {
        rows.push({
          label: `Columnas${suffix}`,
          value: 'SELECT * · el SQL no declara columnas',
          tone: 'warn',
        });
      }
      if (query.dialect !== null) {
        rows.push({ label: `Dialecto${suffix}`, value: query.dialect, tone: 'dim' });
      }
      if (query.parse === 'fallback') {
        rows.push({
          label: `Análisis${suffix}`,
          value: 'sin AST · tablas y columnas aproximadas por texto',
          tone: 'warn',
        });
      }
      if (query.result !== null) {
        rows.push({
          label: `Filas${suffix}`,
          value: `${String(query.result.rowCount)} filas · ${String(
            query.result.columns.length,
          )} columnas${query.result.truncated ? ' · muestra recortada' : ''}`,
          tone: 'ok',
        });
      }
      if (query.note !== null) {
        rows.push({ label: `Nota${suffix}`, value: query.note, tone: 'warn' });
      }
    });

    const codeQuery = codeEntry?.query ?? null;
    const codeLines =
      codeQuery === null || codeQuery.sql === null
        ? []
        : codeQuery.sql.split('\n').map((text, index) => ({
            line: codeQuery.line > 0 ? codeQuery.line + index : index + 1,
            text,
          }));
    const code: HoverTipCode | null =
      codeEntry === undefined || codeQuery === null || codeQuery.sql === null
        ? null
        : {
            file: `${codeEntry.file} · ${SQL_OPERATION_LABEL[codeQuery.operation]}`,
            range: codeQuery.line > 0 ? `línea ${String(codeQuery.line)}` : 'SQL sin línea',
            path: hoverCodePath(codeEntry.file),
            endLine:
              codeQuery.line > 0 && codeLines.length > 1
                ? codeQuery.line + codeLines.length - 1
                : null,
            lines: codeLines,
          };
    const primaryTables =
      codeQuery === null
        ? []
        : codeQuery.tablesRead.length > 0
          ? codeQuery.tablesRead
          : codeQuery.tablesWritten;
    const anyObserved = entries.some((entry) => entry.query.status === 'observed');

    return {
      ...base,
      title:
        codeQuery !== null
          ? `${SQL_OPERATION_LABEL[codeQuery.operation]}${
              primaryTables.length > 0 ? ` · ${primaryTables.join(', ')}` : ''
            }`
          : `${primaryRoute.method.toUpperCase()} ${primaryRoute.path}`,
      subtitle: `${selector} · ${anyObserved ? 'OBSERVADO' : 'ESTÁTICO'}`,
      rows: this.prepareHoverRows(rows),
      code,
      footer: anyObserved
        ? 'SQL ejecutado y asociado a la ruta del elemento por sentencia, sitio de llamada o breakpoint.'
        : 'SQL estático del manejador asociado al elemento · no observado en ejecución.',
    };
  }

  private sqlRoutes(resolution: HoverResolution, provenance: HoverTextProvenance): StaticRoute[] {
    if (provenance.route !== null) return [provenance.route];
    const routes: StaticRoute[] = [];
    for (const candidate of this.staticRequests(resolution)) {
      const route = this.routes.match(candidate.method, stripQuery(candidate.path));
      if (route === null) continue;
      const duplicate = routes.some(
        (entry) =>
          entry.file === route.file &&
          entry.line === route.line &&
          entry.method === route.method &&
          entry.path === route.path,
      );
      if (!duplicate) routes.push(route);
    }
    return routes;
  }

  // Misma identidad que usa el grafo: SQL normalizado. Sin ruta resuelta no se acepta nada,
  // para no volcar consultas de otras peticiones sobre el elemento inspeccionado.
  private associatedSql(routes: readonly StaticRoute[]): HoverSqlEntry[] {
    const entries: HoverSqlEntry[] = [];
    const seen = new Set<string>();
    const add = (entry: HoverSqlEntry): void => {
      const sql = entry.query.sql;
      const key =
        sql === null ? `${entry.query.id}:${String(entry.query.line)}` : normalizeSqlText(sql);
      if (key === '' || seen.has(key)) return;
      seen.add(key);
      entries.push(entry);
    };
    const observations = this.runtime?.recentSqlSince(0) ?? [];

    for (const route of routes) {
      for (const query of staticQueriesForRoute(route)) {
        if (query.sql === null) continue;
        const observed = this.runtimeSql.get(normalizeSqlText(query.sql));
        if (observed !== undefined) {
          add({
            query: {
              ...this.runtimeSqlQuery(observed),
              id: query.id,
              line: query.line,
              column: query.column,
              callMethod: query.callMethod,
              callObject: query.callObject,
              note: joinNotes([query.note, 'Misma sentencia observada en ejecución.']),
            },
            file: observed.file ?? route.file,
            correlation: 'direct',
            driver: observed.driver,
            count: observed.count,
          });
          continue;
        }
        const executed = observations.find(
          (observation) =>
            observation.siteIds.includes(query.id) &&
            observation.breakpoints.some(
              (breakpoint) =>
                breakpoint.method.toUpperCase() === route.method.toUpperCase() &&
                breakpoint.path === route.path,
            ),
        );
        if (executed !== undefined) {
          add({
            query: {
              ...query,
              status: 'observed',
              observedAt: executed.observedAt,
              note: joinNotes([query.note, 'Línea SQL ejecutada con breakpoint en esta ruta.']),
            },
            file: route.file,
            correlation: 'direct',
            driver: null,
            count: 1,
          });
          continue;
        }
        add({ query, file: route.file, correlation: null, driver: null, count: 0 });
      }

      for (const observed of this.runtimeSql.values()) {
        if (observed.file === null || observed.file !== route.file) continue;
        if (observed.line < route.line || observed.line > route.endLine) continue;
        add({
          query: {
            ...this.runtimeSqlQuery(observed),
            note: 'Asociación por archivo y línea del manejador; no verifica el sitio de llamada.',
          },
          file: observed.file,
          correlation: 'heuristic',
          driver: observed.driver,
          count: observed.count,
        });
      }
    }
    return entries;
  }

  private runtimeSqlQuery(observed: FlowRuntimeSql): InspectionSqlQuery {
    const site =
      observed.file !== null && observed.line > 0
        ? `${observed.file}:${String(observed.line)}:${String(observed.column)}:${hashText(observed.sql)}`
        : `runtime:${hashText(observed.sql)}`;
    return {
      id: site,
      status: 'observed',
      operation: observed.operation,
      tablesRead: [...observed.tablesRead],
      tablesWritten: [...observed.tablesWritten],
      columns: observed.columns.map((column) => ({ ...column })),
      dialect: observed.dialect,
      parse: observed.parse,
      selectStar: observed.selectStar,
      sql: observed.sql,
      dynamic: false,
      line: observed.line,
      column: observed.column,
      callMethod: observed.driver,
      callObject: null,
      note: null,
      observedAt: observed.observedAt,
      result: observed.result,
    };
  }

  private fallbackHoverTip(signal: InspectorHoverSignal, mode: InspectionMode): HoverTipData {
    const rows: HoverTipRow[] = [];
    rows.push({ label: 'Elemento', value: `<${signal.element.tag}>` });
    if (signal.element.text !== null) {
      rows.push({ label: 'Texto', value: signal.element.text });
    }
    return {
      mode,
      modeLabel: INSPECTION_MODE_LABEL[mode],
      title: `<${signal.element.tag}>`,
      subtitle: 'No se pudo leer el elemento con CDP.',
      rows,
      code: null,
      footer: null,
      x: signal.x,
      y: signal.y,
      rect: signal.rect,
    };
  }

  private prepareHoverRows(rows: HoverTipRow[]): HoverTipRow[] {
    return rows.map((row) => ({
      label: row.label,
      value: row.value.trim(),
      tone: row.tone,
    }));
  }

  private runtimeOriginRows(link: RuntimeLink): HoverTipRow[] {
    const rows: HoverTipRow[] = [];
    if (link.render !== null) {
      const render = link.render;
      const file = link.renderFile ?? render.file;
      const location =
        file === null
          ? 'sin archivo en el build'
          : `${shortFunctionSource(file)}${
              render.line === null
                ? ''
                : `:${String(render.line)}${
                    render.column === null ? '' : `:${String(render.column)}`
                  }`
            }`;
      rows.push({
        label: 'Render',
        value: `${render.component ?? 'componente'} · ${location}`,
        tone: link.renderFile !== null ? 'ok' : render.file === null ? 'dim' : 'normal',
      });
      if (link.renderLine !== null) {
        rows.push({ label: 'Código', value: link.renderLine, tone: 'ok' });
      } else if (link.renderFile === null && link.renderSymbol !== null) {
        rows.push({
          label: 'Definición',
          value: `${shortFunctionSource(link.renderSymbol.file)}:${String(
            link.renderSymbol.line,
          )} · ${link.renderSymbol.definition}`,
          tone: 'normal',
        });
      }
    } else if (link.functions.length > 0) {
      const chain = link.functions.map((entry) => entry.name).join(' → ');
      const primary = link.functions[0]?.name ?? 'componente';
      const location =
        link.renderSymbol === null
          ? 'sin archivo en el build'
          : `${shortFunctionSource(link.renderSymbol.file)}:${String(link.renderSymbol.line)}`;
      rows.push({
        label: 'Render',
        value: `${primary} · ${location}`,
        tone: link.renderSymbol === null ? 'dim' : 'ok',
      });
      if (link.functions.length > 1) {
        rows.push({ label: 'Cadena', value: chain, tone: 'dim' });
      }
      if (link.renderSymbol !== null) {
        rows.push({ label: 'Definición', value: link.renderSymbol.definition, tone: 'normal' });
      }
    }
    if (link.data !== null) {
      const value = link.data.value === '' ? '' : ` = "${link.data.value}"`;
      rows.push({
        label: 'Dato',
        value: `${link.data.component} · ${link.data.path}${value}`,
        tone: 'ok',
      });
      if (link.requestInfo !== null) {
        rows.push({
          label: 'Respuesta',
          value: `${link.data.jsonPath} · ${link.requestInfo.method} ${link.requestInfo.path}`,
          tone: 'ok',
        });
      }
    }
    if (link.requestInfo !== null) {
      const lines: string[] = [];
      const seen = new Set<string>();
      for (const frame of link.requestInfo.frames) {
        const frameKey = `${frame.functionName ?? ''}|${frame.url}|${String(frame.line)}`;
        if (seen.has(frameKey)) continue;
        seen.add(frameKey);
        lines.push(
          `${frame.functionName ?? 'anónima'} · ${shortFunctionSource(frame.url)}:${String(
            frame.line,
          )}`,
        );
      }
      if (lines.length > 0) {
        rows.push({ label: 'Pila', value: lines.join('\n'), tone: 'ok' });
      }
      const label = runtimeRequestLabel(link);
      if (label !== null) rows.push({ label: 'Petición', value: label.value, tone: label.tone });
    }
    for (const extra of link.entries) {
      if (extra === link.data) continue;
      const value = extra.value === '' ? '' : ` = "${extra.value}"`;
      rows.push({
        label: 'También',
        value: `${extra.component} · ${extra.path}${value} · ${extra.jsonPath}`,
        tone: 'dim',
      });
    }
    if (link.note !== null) rows.push({ label: 'Nota', value: link.note, tone: 'warn' });
    return rows;
  }

  private runtimeRouteRows(link: RuntimeLink): HoverTipRow[] {
    const info = link.requestInfo;
    if (info === null) return [];
    const rows: HoverTipRow[] = [];
    const label = runtimeRequestLabel(link);
    if (label !== null) rows.push({ label: 'Petición', value: label.value, tone: label.tone });
    const route = link.route;
    if (route === null) {
      rows.push({
        label: 'Ruta',
        value: 'sin ruta estática para la petición ejecutada',
        tone: 'dim',
      });
      return rows;
    }
    rows.push({
      label: 'Ruta',
      value: `${route.handlerName ?? 'sin resolver'} · ${route.file}:${String(route.line)}`,
      tone: 'ok',
    });
    rows.push({
      label: 'Líneas',
      value: `${String(route.line)}–${String(route.endLine)} · ${route.framework}`,
      tone: 'dim',
    });
    if (route.note !== null) rows.push({ label: 'Nota', value: route.note, tone: 'warn' });
    return rows;
  }

  private runtimeJsonRows(link: RuntimeLink): HoverTipRow[] {
    const rows: HoverTipRow[] = [];
    if (link.data !== null) {
      rows.push({ label: 'JSON', value: `${link.data.jsonPath} · respuesta`, tone: 'ok' });
    }
    const label = runtimeRequestLabel(link);
    if (label !== null) rows.push({ label: 'Petición', value: label.value, tone: label.tone });
    for (const extra of link.entries) {
      if (extra === link.data) continue;
      const value = extra.value === '' ? '' : ` = "${extra.value}"`;
      rows.push({ label: 'También', value: `${extra.jsonPath}${value}`, tone: 'dim' });
    }
    if (link.note !== null) rows.push({ label: 'Nota', value: link.note, tone: 'warn' });
    return rows;
  }

  private provenanceDataRows(element: HoverElementInfo, match: JsonTextMatch): HoverTipRow[] {
    const rows: HoverTipRow[] = [];
    const matchedNumbers = displayNumbers(match.value);
    for (const entry of element.dataValues) {
      const sameText = entry.value.trim() === match.value.trim();
      const sameNumber =
        matchedNumbers.length > 0 &&
        displayNumbers(entry.value).some((value) => matchedNumbers.includes(value));
      if (!sameText && !sameNumber) continue;
      rows.push({
        label: 'Dato',
        value: `${entry.component} · ${entry.path} = "${entry.value}"`,
        tone: 'ok',
      });
    }
    return rows;
  }

  private staticRequests(resolution: HoverResolution): StaticRequestCandidate[] {
    const element = resolution.element;
    const candidates: StaticRequestCandidate[] = [];
    const add = (
      methodRaw: string,
      rawUrl: string | null | undefined,
      source: string,
      detail: string | null,
    ): void => {
      if (rawUrl === null || rawUrl === undefined) return;
      const raw = rawUrl.trim();
      if (raw === '' || raw.length > 500) return;
      if (/^(?:#|javascript:|mailto:|tel:|data:|blob:)/i.test(raw)) return;
      const method = methodRaw.trim().toUpperCase().slice(0, 10);
      if (!/^[A-Z]+$/.test(method)) return;
      const target = this.resolveStaticTarget(raw);
      if (target === null) return;
      const path = stripQuery(target.path);
      if (!path.startsWith('/')) return;
      if (candidates.some((entry) => entry.method === method && entry.path === path)) return;
      candidates.push({ method, path, url: target.url, source, detail });
    };

    if (element.form !== null && element.form.action !== '') {
      add(element.form.method, element.form.action, 'form action', 'formulario');
    }
    if (element.link !== null) {
      add('GET', element.link, 'href', 'enlace');
    }
    for (const attribute of element.attributes) {
      if (!/^data-(?:url|endpoint|href|action)$/i.test(attribute.name)) continue;
      if (attribute.value === '') continue;
      add('GET', attribute.value, attribute.name, null);
    }
    const handler = resolution.handler;
    if (handler !== null && handler.code !== null) {
      const code = handler.code.lines.map((line) => line.text).join('\n');
      for (const found of extractRequestsFromCode(code)) {
        add(
          found.method,
          found.url,
          found.source,
          handlerLabel(handler.name, handler.profile, 'función sin nombre'),
        );
      }
    }
    return candidates;
  }

  private resolveStaticTarget(raw: string): { url: string; path: string } | null {
    const base = this.state.currentUrl ?? this.state.config?.frontend.url ?? null;
    try {
      const url = new URL(raw, base ?? undefined);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      return { url: url.toString(), path: url.pathname };
    } catch {
      return null;
    }
  }

  private lastObservedRequest(method: string, path: string): CapturedRequest | null {
    const requests = this.buffer?.all();
    if (requests === undefined) return null;
    const normalizedMethod = method.toUpperCase();
    for (let index = requests.length - 1; index >= 0; index -= 1) {
      const request = requests[index];
      if (request === undefined) continue;
      if (request.method.toUpperCase() !== normalizedMethod) continue;
      if (stripQuery(request.path) !== path) continue;
      return request;
    }
    return null;
  }

  private recordRequestActivity(request: CapturedRequest): void {
    const status =
      request.outcome === 'failed'
        ? 'ERR'
        : request.statusCode === null
          ? '—'
          : String(request.statusCode);
    let tone: ActivityTone = 'ok';
    if (
      request.outcome === 'failed' ||
      (request.statusCode !== null && request.statusCode >= 500)
    ) {
      tone = 'error';
    } else if (request.statusCode !== null && request.statusCode >= 400) {
      tone = 'warning';
    }
    const details = [
      REQUEST_ORIGIN_LABEL[request.origin],
      request.host,
      durationLabel(request.durationMs),
    ];
    if (request.error !== null) details.push(request.error);
    this.recordActivity({
      category: 'request',
      tone,
      title: `${request.method} ${stripQuery(request.path)} · ${status}`,
      detail: details.join(' · '),
      method: request.method,
      path: stripQuery(request.path),
    });
  }

  private isPreflight(request: CapturedRequest): boolean {
    return (
      request.method === 'OPTIONS' &&
      Object.keys(request.headers).some(
        (header) => header.toLowerCase() === 'access-control-request-method',
      )
    );
  }

  private toCdpTime(at: number): number | null {
    return this.cdpClockOffsetMs === null ? null : at - this.cdpClockOffsetMs;
  }

  private isBackendTraffic(request: CapturedRequest): boolean {
    if (request.origin === 'backend') return true;
    return this.routes.match(request.method, stripQuery(request.path)) !== null;
  }

  private phaseForStartedAt(session: InspectionSession, startedAt: number): InspectionRequestPhase {
    if (session.source === 'code') return 'background';
    const clickedAtCdp = this.toCdpTime(session.clickedAt) ?? session.clickedAt;
    if (startedAt < clickedAtCdp - INSPECTION_LEEWAY_MS) return 'background';
    if (startedAt > clickedAtCdp + INSPECTION_WINDOW_MS) return 'background';
    return 'after-click';
  }

  private seedBackgroundRequests(session: InspectionSession): void {
    const buffer = this.buffer;
    if (buffer === null) return;
    for (const request of buffer.all()) {
      if (!this.isBackendTraffic(request) || this.isPreflight(request)) continue;
      this.addInspectionRequest(
        session,
        request,
        this.phaseForStartedAt(session, request.startedAt),
      );
    }
    this.autoSelect(session);
  }

  private requestCorrelation(
    initiator: RequestInitiator | null | undefined,
    handler: InspectionHandler | null,
  ): InspectionCorrelation {
    if (handler === null) {
      return 'heuristic';
    }
    for (const frame of initiator?.frames ?? []) {
      if (sameSourceLocation(frame, handler)) {
        return 'direct';
      }
    }
    return 'heuristic';
  }

  private addInspectionRequest(
    session: InspectionSession,
    request: CapturedRequest,
    phase: InspectionRequestPhase,
  ): InspectionRequest {
    const initiator = request.initiator ?? null;
    const initiatorFunction = initiator?.frames[0]?.functionName ?? null;
    const item: InspectionRequest = {
      id: request.id,
      method: request.method,
      path: request.path,
      startedAt: request.startedAt,
      wallStartedAt: request.wallStartedAt,
      statusCode: request.statusCode,
      durationMs: request.durationMs,
      outcome: request.outcome,
      correlation: this.requestCorrelation(initiator, session.card.handler),
      initiatorFunction,
      phase,
      backend: this.backendSummaryFor(request.method, request.path),
      requestBody: request.requestBody,
      responseBody: request.responseBody,
    };
    session.requests.set(item.id, item);
    session.initiators.set(item.id, initiator);
    const card = session.card;
    card.requests.push(item);
    card.requests.sort((left, right) => left.startedAt - right.startedAt);
    addEvidence(card, 'RUNTIME');
    return item;
  }

  private recordInspectionRequest(request: CapturedRequest): void {
    const session = this.inspectionSession;
    if (session === null) return;
    if (!this.isBackendTraffic(request) || this.isPreflight(request)) return;

    const existing = session.requests.get(request.id);
    if (existing !== undefined) {
      existing.statusCode = request.statusCode;
      existing.durationMs = request.durationMs;
      existing.outcome = request.outcome;
      existing.requestBody = request.requestBody;
      existing.responseBody = request.responseBody;
      const initiator = request.initiator ?? null;
      if (initiator !== null) {
        session.initiators.set(request.id, initiator);
        const initiatorFunction = initiator.frames[0]?.functionName ?? null;
        if (initiatorFunction !== null) existing.initiatorFunction = initiatorFunction;
        existing.correlation = this.requestCorrelation(initiator, session.card.handler);
      }
      if (existing.backend === null) {
        existing.backend = this.backendSummaryFor(request.method, request.path);
      }
      this.autoSelect(session);
      this.updatePanel(session.card);
      return;
    }

    this.addInspectionRequest(session, request, this.phaseForStartedAt(session, request.startedAt));
    this.autoSelect(session);
    this.updatePanel(session.card);
  }

  private autoSelect(session: InspectionSession): void {
    if (session.selectedByUser) return;
    const card = session.card;
    const afterClick = card.requests.filter((item) => item.phase === 'after-click');
    let candidate: InspectionRequest | undefined;
    if (afterClick.length > 0) {
      candidate = afterClick.find((item) => item.correlation === 'direct') ?? afterClick[0];
    } else if (card.selectedRequestId === null) {
      const background = card.requests.filter((item) => item.phase === 'background');
      candidate = background[background.length - 1];
    }
    if (candidate === undefined || candidate.id === card.selectedRequestId) return;
    this.selectRequest(session, candidate);
  }

  private selectRequest(session: InspectionSession, request: InspectionRequest): void {
    const card = session.card;
    card.selectedRequestId = request.id;
    card.endpoint = { method: request.method, path: request.path };
    card.backend = null;
    card.queries = [];
    card.execution = null;
    card.level = 'N0';
    card.note = null;
    this.resolveBackend(session);
    this.updatePanel(card);
  }

  private selectedRequest(session: InspectionSession): InspectionRequest | null {
    const id = session.card.selectedRequestId;
    if (id === null) return null;
    return session.requests.get(id) ?? null;
  }

  private backendSummary(route: StaticRoute): InspectionRequestBackend {
    return {
      routePath: route.path,
      handlerName: route.handlerName,
      file: route.file,
      line: route.line,
      routeLine: route.routeLine,
      framework: route.framework,
      resolved: route.resolved,
      note: route.note,
    };
  }

  private backendSummaryFor(method: string, requestPath: string): InspectionRequestBackend | null {
    const route = this.routes.match(method, stripQuery(requestPath));
    return route === null ? null : this.backendSummary(route);
  }

  private refreshRequestBackends(session: InspectionSession): void {
    for (const request of session.card.requests) {
      if (request.backend === null) {
        request.backend = this.backendSummaryFor(request.method, request.path);
      }
    }
  }

  private resolveBackend(session: InspectionSession): void {
    const request = this.selectedRequest(session);
    if (request === null) return;
    const requestPath = stripQuery(request.path);
    const route = this.routes.match(request.method, requestPath);
    if (route !== null) {
      this.applyBackend(session, request, route);
      return;
    }
    if (session.routeLookupPending) return;
    session.routeLookupPending = true;
    void this.routes
      .refresh()
      .then(() => {
        session.routeLookupPending = false;
        this.syncInspectorRoutes();
        if (this.inspectionSession !== session) return;
        this.refreshRequestBackends(session);
        const current = this.selectedRequest(session);
        if (current === null) return;
        const found = this.routes.match(current.method, stripQuery(current.path));
        if (found !== null) {
          this.applyBackend(session, current, found);
        } else {
          session.card.note =
            this.options.getWorkspaceRoot() === null
              ? 'Abre el proyecto del backend.'
              : 'Sin ruta estática en el proyecto.';
          this.tryAttachExecution(session);
          this.updatePanel(session.card);
        }
      })
      .catch(() => {
        session.routeLookupPending = false;
      });
  }

  private applyBackend(
    session: InspectionSession,
    request: InspectionRequest,
    route: StaticRoute,
  ): void {
    const summary = this.backendSummary(route);
    request.backend = summary;
    const source = this.readBackendSource(route);
    const backend: InspectionBackend = {
      ...summary,
      method: route.method.toUpperCase(),
      endLine: route.endLine,
      code: source.code,
      codeNote: source.note,
    };
    session.card.backend = backend;
    // La tarjeta de clic y el tooltip comparten la misma asociación de SQL por ruta.
    session.card.queries = this.associatedSql([route]).map((entry) => ({
      ...entry.query,
      note: joinNotes([
        entry.query.note,
        entry.count > 1 ? `${String(entry.count)} ejecuciones observadas.` : null,
      ]),
    }));
    if (session.card.level !== 'N2') {
      session.card.level = 'N1';
    }
    addEvidence(session.card, 'STATIC');
    this.tryAttachSql(session);
    this.tryAttachExecution(session);
    this.updatePanel(session.card);
  }

  private onSqlObserved(observation: SqlObservation): void {
    const routes = observation.breakpoints
      .map((breakpoint) => `${breakpoint.method.toUpperCase()} ${breakpoint.path}`)
      .join(', ');
    this.recordActivity({
      category: 'sql',
      tone: 'ok',
      title: 'Línea SQL ejecutada',
      detail: [observation.file + ':' + String(observation.line), routes, observation.functionName]
        .filter((part): part is string => part !== null && part !== '')
        .join(' · '),
      file: observation.file,
      line: observation.line,
    });
    const session = this.inspectionSession;
    if (session === null) return;
    if (
      observation.observedAt < session.clickedAt - INSPECTION_LEEWAY_MS ||
      observation.observedAt > session.clickedAt + INSPECTION_WINDOW_MS
    ) {
      return;
    }
    const duplicate = session.sqlObservations.some(
      (item) =>
        item.observedAt === observation.observedAt &&
        item.file === observation.file &&
        item.line === observation.line,
    );
    if (duplicate) return;
    session.sqlObservations.push(observation);
    if (this.tryAttachSql(session)) {
      this.updatePanel(session.card);
    }
  }

  private tryAttachSql(session: InspectionSession): boolean {
    const card = session.card;
    if (card.queries.length === 0 || session.sqlObservations.length === 0) {
      return false;
    }
    const endpoint = card.endpoint;
    if (endpoint === null) {
      return false;
    }
    const method = endpoint.method.toUpperCase();
    const path = stripQuery(endpoint.path);
    const backend = card.backend;
    let changed = false;
    for (const query of card.queries) {
      if (query.status === 'observed') {
        continue;
      }
      const hit = session.sqlObservations.find(
        (observation) =>
          observation.siteIds.includes(query.id) &&
          observation.breakpoints.some((breakpoint) => {
            if (breakpoint.method.toUpperCase() !== method) return false;
            return backend !== null
              ? breakpoint.path === backend.routePath
              : breakpoint.path === path;
          }),
      );
      if (hit === undefined) {
        continue;
      }
      query.status = 'observed';
      query.observedAt = hit.observedAt;
      addEvidence(card, 'RUNTIME');
      changed = true;
      this.log.info('Consulta SQL asociada a la inspección', {
        file: backend?.file ?? null,
        line: query.line,
        operation: query.operation,
        routes: hit.breakpoints,
      });
    }
    return changed;
  }

  private onJsonCaptureChanged(info: JsonCaptureInfo): void {
    this.jsonCaptureInfo = {
      ok: info.ok,
      hooks: [...info.hooks],
      error: info.error,
      movements: 0,
      bodies: 0,
      lastAt: null,
    };
    this.updateFlowWindows();
    this.scheduleDataPush('json');
    if (!info.ok) {
      this.recordActivity({
        category: 'backend',
        tone: 'warning',
        title: 'La captura JSON en runtime no está disponible',
        detail: info.error ?? 'El inspector no pudo instalar los hooks de JSON.',
      });
      return;
    }
    this.recordActivity({
      category: 'json',
      title: 'Captura JSON de runtime activa',
      detail: `Hooks: ${info.hooks.join(', ')} · cuerpos completos, solo en memoria`,
    });
  }

  private onJsonCaptured(execution: CapturedJsonExecution): void {
    const body = execution.truncated ? null : sanitizeJsonBody(execution.body, MAX_BODY_CHARS);
    if (body === null && !execution.truncated) return;
    const key = [
      execution.kind,
      execution.direction,
      execution.method ?? '',
      execution.path ?? '',
      execution.status === null ? '' : String(execution.status),
      body === null ? '' : `${String(body.text.length)}:${hashText(body.text)}`,
    ].join('\u0000');
    const frame = this.jsonFrame(execution);
    const previous = this.runtimeJson.get(key);
    this.jsonMovements += 1;
    if (body !== null) this.jsonBodies += 1;
    this.jsonLastAt = execution.at;
    // Al repetir un movimiento pasa a ser el más reciente para el descarte.
    if (previous !== undefined) this.runtimeJson.delete(key);
    else if (this.runtimeJson.size >= 2000) {
      const oldest = this.runtimeJson.keys().next();
      if (!oldest.done) this.runtimeJson.delete(oldest.value);
    }
    this.runtimeJson.set(key, {
      id: previous?.id ?? `json-${String(++this.jsonRuntimeSequence)}`,
      kind: execution.kind,
      direction: execution.direction,
      method: execution.method,
      path: execution.path,
      status: execution.status,
      at: execution.at,
      count: (previous?.count ?? 0) + 1,
      file: frame?.file ?? previous?.file ?? null,
      line: frame?.line ?? previous?.line ?? 0,
      column: frame?.column ?? previous?.column ?? 0,
      body: body?.text ?? previous?.body ?? null,
      truncated:
        execution.truncated || (body?.truncated ?? false) || (previous?.truncated ?? false),
    });
    this.scheduleDataPush('json');
    if (!this.runtimeJsonActivitySeen.has(key)) {
      this.runtimeJsonActivitySeen.add(key);
      if (this.runtimeJsonActivitySeen.size > 500) this.runtimeJsonActivitySeen.clear();
      const where =
        execution.method !== null && execution.path !== null
          ? `${execution.method} ${execution.path}${
              execution.status === null ? '' : ` · ${String(execution.status)}`
            }`
          : null;
      this.recordActivity({
        category: 'json',
        tone: 'ok',
        title: `JSON ${JSON_KIND_LABEL[execution.kind]}${where === null ? '' : ` · ${where}`}`,
        detail:
          body === null
            ? 'Cuerpo recortado; no se muestra para no exponer datos sin enmascarar.'
            : body.text,
        file: frame?.file ?? null,
        line: frame?.line ?? null,
      });
    }
  }

  private jsonFrame(execution: CapturedJsonExecution): RelativeFrame | null {
    for (const frame of execution.frames) {
      const file = this.relativeFramePath(frame.file);
      if (file === null) continue;
      return { file, line: frame.line, column: frame.column };
    }
    return null;
  }

  private onSqlCaptureChanged(info: SqlCaptureInfo): void {
    this.sqlCaptureInfo = {
      ok: info.ok,
      drivers: [...info.drivers],
      prisma: info.prisma,
      error: info.error,
      executions: 0,
      sampled: 0,
      lastAt: null,
    };
    this.updateFlowWindows();
    if (!info.ok) {
      this.recordActivity({
        category: 'backend',
        tone: 'warning',
        title: 'La captura SQL en runtime no está disponible',
        detail: info.error ?? 'El inspector no pudo instalar los hooks de los drivers.',
      });
      return;
    }
    if (info.drivers.length === 0) {
      this.recordActivity({
        category: 'backend',
        tone: 'warning',
        title: 'Sin drivers SQL detectados',
        detail: info.prisma
          ? 'Prisma usa un motor propio y no expone el SQL al driver de Node. La captura cubre pg, mysql2, mysql, sqlite3 y better-sqlite3.'
          : 'La captura cubre pg, mysql2, mysql, sqlite3 y better-sqlite3.',
      });
      return;
    }
    const detail = [
      `Drivers: ${info.drivers.join(', ')}`,
      'consulta y muestra de filas devueltas; sin parámetros',
    ];
    if (info.prisma) {
      detail.push('Prisma usa un motor propio: su SQL no se puede leer desde el driver');
    }
    this.recordActivity({
      category: 'backend',
      title: 'Captura SQL de drivers activa',
      detail: detail.join(' · '),
    });
  }

  private sqlAnalysis(sql: string): ReturnType<typeof analyzeSql> {
    const cached = this.sqlAnalysisCache.get(sql);
    if (cached !== undefined) return cached;
    const result = analyzeSql(sql);
    if (this.sqlAnalysisCache.size > 500) this.sqlAnalysisCache.clear();
    this.sqlAnalysisCache.set(sql, result);
    return result;
  }

  private onSqlCaptured(execution: CapturedSqlExecution): void {
    const key = `${String(execution.at)}:${execution.driver}:${execution.sql.slice(0, 200)}`;
    if (!this.runtimeSqlActivitySeen.has(key)) {
      this.runtimeSqlActivitySeen.add(key);
      if (this.runtimeSqlActivitySeen.size > 500) this.runtimeSqlActivitySeen.clear();
      const analysis = this.sqlAnalysis(execution.sql)[0];
      const tables =
        analysis === undefined
          ? []
          : [...new Set([...analysis.tablesRead, ...analysis.tablesWritten])];
      const frame = this.primaryFrame(execution);
      this.recordActivity({
        category: 'sql',
        tone: 'ok',
        title: `SQL ${(analysis?.operation ?? sqlOperationFromText(execution.sql)).toUpperCase()}${
          tables.length === 0 ? '' : ` · ${tables.slice(0, 3).join(', ')}`
        } · ${execution.driver}`,
        detail: execution.sql,
        file: frame?.file ?? null,
        line: frame?.line ?? null,
      });
    }
    this.recordRuntimeSql(execution);
    const session = this.inspectionSession;
    if (session === null) return;
    if (this.applyCapturedSql(session, execution)) {
      this.updatePanel(session.card);
    }
  }

  private recordRuntimeSql(execution: CapturedSqlExecution): void {
    const normalized = normalizeSqlText(execution.sql);
    if (normalized === '') return;
    this.sqlExecutions += 1;
    if (execution.sample !== null) this.sqlSampled += 1;
    this.sqlLastAt = execution.at;
    const previous = this.runtimeSql.get(normalized);
    const analysis = this.sqlAnalysis(execution.sql)[0];
    const frame = this.primaryFrame(execution);
    this.runtimeSql.set(normalized, {
      sql: execution.sql,
      driver: execution.driver,
      observedAt: execution.at,
      count: (previous?.count ?? 0) + 1,
      file: frame?.file ?? previous?.file ?? null,
      line: frame?.line ?? previous?.line ?? 0,
      column: frame?.column ?? previous?.column ?? 0,
      operation: analysis?.operation ?? previous?.operation ?? sqlOperationFromText(execution.sql),
      tablesRead:
        analysis === undefined ? [...(previous?.tablesRead ?? [])] : [...analysis.tablesRead],
      tablesWritten:
        analysis === undefined ? [...(previous?.tablesWritten ?? [])] : [...analysis.tablesWritten],
      columns:
        analysis === undefined
          ? (previous?.columns ?? []).map((column) => ({ ...column }))
          : analysis.columns.map((column) => ({ ...column })),
      dialect: analysis?.dialect ?? previous?.dialect ?? null,
      parse: analysis?.parse ?? previous?.parse ?? 'fallback',
      selectStar: analysis?.selectStar ?? previous?.selectStar ?? false,
      result: this.inspectionResult(execution) ?? previous?.result ?? null,
    });
    this.markFlowDirty();
  }

  private applyCapturedSql(session: InspectionSession, execution: CapturedSqlExecution): boolean {
    const card = session.card;
    if (
      execution.at < session.clickedAt - INSPECTION_LEEWAY_MS ||
      execution.at > session.clickedAt + INSPECTION_WINDOW_MS
    ) {
      return false;
    }
    const normalized = normalizeSqlText(execution.sql);
    if (normalized === '') return false;

    const bySite = this.findSqlBySite(card.queries, execution);
    if (bySite !== null) {
      return this.observeQuery(card, bySite.query, execution, 'direct', bySite.site);
    }

    const known = card.queries.find(
      (query) => query.sql !== null && normalizeSqlText(query.sql) === normalized,
    );
    if (known !== undefined) {
      return this.observeQuery(card, known, execution, 'heuristic', null);
    }

    const observed = this.runtimeSql.get(normalized);
    if (observed === undefined) return false;
    const frame = this.primaryFrame(execution);
    const backend = card.backend;
    const endpoint = card.endpoint;
    const inHandler =
      backend !== null &&
      frame !== null &&
      frame.file === backend.file &&
      frame.line >= backend.line &&
      frame.line <= backend.endLine;
    const routePath =
      backend !== null ? backend.routePath : endpoint !== null ? stripQuery(endpoint.path) : null;
    const routeMethod = endpoint === null ? null : endpoint.method.toUpperCase();
    const byBreakpoint =
      frame !== null &&
      routePath !== null &&
      session.sqlObservations.some(
        (observation) =>
          observation.file === frame.file &&
          observation.line === frame.line &&
          observation.breakpoints.some(
            (breakpoint) =>
              breakpoint.path === routePath &&
              (routeMethod === null || breakpoint.method.toUpperCase() === routeMethod),
          ),
      );
    // Sin asociación con el manejador del elemento no se añade SQL de otras peticiones.
    if (!inHandler && !byBreakpoint) return false;

    const clipped = shorten(observed.sql, 700);
    card.queries.push({
      ...this.runtimeSqlQuery(observed),
      sql: clipped,
      note: joinNotes([
        inHandler
          ? 'Asociación por archivo y línea dentro del manejador resuelto.'
          : 'Asociación por breakpoint de la ruta en la línea ejecutada.',
        clipped.length < observed.sql.length
          ? 'Sentencia recortada a 700 caracteres por límite de memoria.'
          : null,
      ]),
    });
    addEvidence(card, 'RUNTIME');
    this.log.info('Consulta SQL capturada asociada al manejador', {
      driver: execution.driver,
      file: frame?.file ?? null,
      line: frame?.line ?? null,
      operation: observed.operation,
      correlation: inHandler ? 'handler-range' : 'breakpoint',
    });
    return true;
  }

  private findSqlBySite(
    queries: readonly InspectionSqlQuery[],
    execution: CapturedSqlExecution,
  ): { query: InspectionSqlQuery; site: RelativeFrame } | null {
    for (const frame of execution.frames) {
      const file = this.relativeFramePath(frame.file);
      if (file === null) continue;
      const prefix = `${file}:${String(frame.line)}:${String(frame.column)}:`;
      const query = queries.find((candidate) => candidate.id.startsWith(prefix));
      if (query !== undefined) {
        return { query, site: { file, line: frame.line, column: frame.column } };
      }
    }
    return null;
  }

  private observeQuery(
    card: InspectionCard,
    query: InspectionSqlQuery,
    execution: CapturedSqlExecution,
    correlation: InspectionCorrelation,
    site: RelativeFrame | null,
  ): boolean {
    const result = this.inspectionResult(execution);
    let changed = false;
    if (
      result !== null &&
      (query.result === null || query.result.observedAt !== result.observedAt)
    ) {
      query.result = result;
      changed = true;
    }
    if (query.status === 'observed') return changed;
    query.status = 'observed';
    query.observedAt = execution.at;
    query.note = joinNotes([
      query.note,
      correlation === 'direct' && site !== null
        ? `Coincidencia directa por sitio de llamada: ${site.file}:${String(site.line)}.`
        : 'Coincidencia heurística por texto SQL normalizado; no verifica el sitio de llamada.',
    ]);
    addEvidence(card, 'RUNTIME');
    this.log.info('Consulta SQL capturada coincide con una consulta estática', {
      driver: execution.driver,
      operation: query.operation,
      correlation,
    });
    return true;
  }

  private inspectionResult(execution: CapturedSqlExecution): InspectionSqlResult | null {
    const sample = execution.sample;
    if (sample === null) return null;
    return cloneInspectionSqlResult({
      ...sample,
      observedAt: execution.at,
      driver: execution.driver,
    });
  }

  private primaryFrame(execution: CapturedSqlExecution): RelativeFrame | null {
    for (const frame of execution.frames) {
      const file = this.relativeFramePath(frame.file);
      if (file === null) continue;
      return { file, line: frame.line, column: frame.column };
    }
    return null;
  }

  private relativeFramePath(file: string): string | null {
    let absolute = file;
    if (file.startsWith('file:')) {
      try {
        absolute = fileURLToPath(file);
      } catch {
        return null;
      }
    }
    return this.relativeFilePath(absolute);
  }

  private relativeFilePath(absolute: string): string | null {
    const root = this.options.getWorkspaceRoot();
    if (root === null) return null;
    if (!path.isAbsolute(absolute)) return null;
    const relative = path.relative(root, absolute);
    if (
      relative === '' ||
      relative === '..' ||
      relative.startsWith(`..${path.sep}`) ||
      relative.startsWith('../') ||
      path.isAbsolute(relative)
    ) {
      return null;
    }
    return toPosixPath(relative);
  }

  private readBackendSource(route: StaticRoute): BackendSource {
    const root = this.options.getWorkspaceRoot();
    if (root === null) {
      return {
        code: null,
        note: 'Sin proyecto abierto.',
      };
    }
    try {
      return {
        code: readCodeBlock(root, route.file, route.line, route.endLine, {
          maxLines: MAX_BACKEND_CODE_LINES,
        }),
        note: null,
      };
    } catch (error) {
      return {
        code: null,
        note: error instanceof Error ? error.message : 'No se pudo leer el código del manejador.',
      };
    }
  }

  private syncInspectorRoutes(): void {
    if (!this.inspectionEnabled || this.runtime === null) return;
    void this.runtime.setRoutes(this.routes.all()).catch((error: unknown) => {
      this.log.warn('No se pudieron sincronizar los puntos de parada', {
        message: error instanceof Error ? error.message : String(error),
      });
    });
  }

  private onRuntimeChanged(runtime: InspectionRuntime): void {
    const changed = this.lastRuntimeStatus !== runtime.status;
    this.lastRuntimeStatus = runtime.status;
    this.panelRuntime = runtime;
    if (changed && runtime.status === 'connected') {
      this.recordActivity({
        category: 'backend',
        title: 'Inspector de Node conectado',
        detail: runtime.message,
      });
    } else if (changed && runtime.status === 'unavailable') {
      this.recordActivity({
        category: 'backend',
        tone: 'warning',
        title: 'Inspector de Node no disponible',
        detail: runtime.message,
      });
    }
    this.updatePanel(this.inspectionSession?.card ?? null);
  }

  private onNodeExecution(execution: InspectionExecution): void {
    const routes = execution.breakpoints
      .map((breakpoint) => `${breakpoint.method.toUpperCase()} ${breakpoint.path}`)
      .join(', ');
    this.recordActivity({
      category: 'backend',
      title:
        execution.functionName === null
          ? 'Ejecución en el backend'
          : `Ejecución de ${execution.functionName}`,
      detail: [execution.file + ':' + String(execution.line), routes]
        .filter((part) => part !== '')
        .join(' · '),
      file: execution.file,
      line: execution.line,
    });
    const session = this.inspectionSession;
    if (session === null) return;
    if (
      execution.observedAt < session.clickedAt - INSPECTION_LEEWAY_MS ||
      execution.observedAt > session.clickedAt + INSPECTION_WINDOW_MS
    ) {
      return;
    }
    const duplicate = session.executions.some(
      (item) =>
        item.observedAt === execution.observedAt &&
        item.file === execution.file &&
        item.line === execution.line,
    );
    if (duplicate) return;
    session.executions.push(execution);
    this.tryAttachExecution(session);
  }

  private tryAttachExecution(session: InspectionSession): void {
    const card = session.card;
    if (card.execution !== null) return;
    const endpoint = card.endpoint;
    if (endpoint === null) return;
    const method = endpoint.method.toUpperCase();
    const path = stripQuery(endpoint.path);
    const backend = card.backend;
    const candidate = session.executions.find((execution) =>
      execution.breakpoints.some((breakpoint) => {
        if (breakpoint.method.toUpperCase() !== method) return false;
        return backend !== null ? breakpoint.path === backend.routePath : breakpoint.path === path;
      }),
    );
    if (candidate === undefined) return;
    card.execution = candidate;
    card.level = 'N2';
    addEvidence(card, 'RUNTIME');
    this.log.info('Ejecución asociada a la inspección', {
      file: candidate.file,
      line: candidate.line,
      function: candidate.functionName,
    });
    this.updatePanel(card);
  }

  private updatePanel(card: InspectionCard | null): void {
    if (card !== null) {
      this.flowLedger.upsert(card);
      this.markFlowDirty();
    }
    this.panel.update({
      card,
      runtime: { ...this.panelRuntime },
      inspectionEnabled: this.state.inspectionEnabled,
      mode: this.inspectionMode,
    });
  }

  private hostWindow(): BrowserWindow | null {
    const window = this.chromeWindow ?? this.window ?? this.getWindow();
    return window !== null && !window.isDestroyed() ? window : null;
  }

  private handleCdpMessage(method: string, params: unknown): void {
    switch (method) {
      case 'Network.requestWillBeSent':
        this.onRequestWillBeSent(params as CdpRequestWillBeSent);
        break;
      case 'Network.responseReceived':
        this.onResponseReceived(params as CdpResponseReceived);
        break;
      case 'Network.loadingFinished':
        this.onLoadingFinished(params as CdpLoadingFinished);
        break;
      case 'Network.loadingFailed':
        this.onLoadingFailed(params as CdpLoadingFailed);
        break;
      case 'Runtime.consoleAPICalled':
        this.onConsoleApiCalled(params as CdpConsoleApiCalled);
        break;
      case 'Runtime.exceptionThrown':
        this.onExceptionThrown(params as CdpExceptionThrown);
        break;
      case 'Log.entryAdded':
        this.onLogEntryAdded(params as CdpLogEntryAdded);
        break;
      case 'Debugger.paused': {
        void this.view?.webContents.debugger.sendCommand('Debugger.resume').catch(() => undefined);
        break;
      }
      default:
        break;
    }
  }

  private onRequestWillBeSent(params: CdpRequestWillBeSent): void {
    const buffer = this.buffer;
    if (buffer === null) return;
    this.cdpClockOffsetMs = Date.now() - params.timestamp * 1000;

    let redirects = this.redirects.get(params.requestId) ?? 0;
    if (params.redirectResponse !== undefined) {
      const current = this.pending.get(params.requestId);
      if (current !== undefined) {
        const finished = buffer.finish(current.storeId, {
          statusCode: params.redirectResponse.status,
          mimeType: params.redirectResponse.mimeType ?? null,
          durationMs: (params.timestamp - current.startedAt) * 1000,
        });
        if (finished !== null) {
          this.dirty.add(finished.id);
          this.recordRequestActivity(finished);
          this.recordInspectionRequest(finished);
        }
        this.scheduleFlush();
      }
      redirects += 1;
      this.redirects.set(params.requestId, redirects);
    }

    const storeId = redirects === 0 ? params.requestId : `${params.requestId}:${redirects}`;
    const requestBody = sanitizeJsonBody(params.request.postData, MAX_BODY_CHARS);
    const wallTimestamp =
      params.wallTime !== undefined && Number.isFinite(params.wallTime) && params.wallTime > 0
        ? params.wallTime * 1000
        : Date.now();
    const created = buffer.begin({
      requestId: storeId,
      url: params.request.url,
      method: params.request.method,
      resourceType: params.type ?? 'Other',
      timestamp: params.timestamp * 1000,
      wallTimestamp,
      initiator: params.initiator ?? null,
      headers: params.request.headers ?? null,
      requestBody,
    });
    if (created === null) return;

    this.pending.set(params.requestId, {
      storeId,
      startedAt: params.timestamp,
      statusCode: null,
      mimeType: null,
    });
    this.dirty.add(created.id);
    this.recordInspectionRequest(created);
    if (requestBody === null && hasJsonContentType(params.request.headers)) {
      void this.captureRequestBody(storeId, params.requestId);
    }
    this.scheduleFlush();
  }

  private onResponseReceived(params: CdpResponseReceived): void {
    const current = this.pending.get(params.requestId);
    if (current === undefined) return;
    current.statusCode = params.response.status;
    current.mimeType = params.response.mimeType ?? null;
    const updated = this.buffer?.setResponseHeaders(current.storeId, params.response.headers);
    if (updated != null) {
      this.dirty.add(updated.id);
      this.scheduleFlush();
    }
  }

  private onLoadingFinished(params: CdpLoadingFinished): void {
    const current = this.pending.get(params.requestId);
    if (current === undefined || this.buffer === null) return;
    const finished = this.buffer.finish(current.storeId, {
      statusCode: current.statusCode,
      mimeType: current.mimeType,
      durationMs: (params.timestamp - current.startedAt) * 1000,
    });
    this.pending.delete(params.requestId);
    this.redirects.delete(params.requestId);
    if (finished !== null) {
      this.dirty.add(finished.id);
      this.recordRequestActivity(finished);
      this.recordInspectionRequest(finished);
      void this.captureResponseBody(
        finished.id,
        params.requestId,
        finished.mimeType,
        finished.resourceType,
      );
    }
    this.scheduleFlush();
  }

  private async captureRequestBody(storeId: string, requestId: string): Promise<void> {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    try {
      const response = (await view.webContents.debugger.sendCommand('Network.getRequestPostData', {
        requestId,
      })) as { postData?: string };
      if (typeof response.postData !== 'string') return;
      const body = sanitizeJsonBody(response.postData, MAX_BODY_CHARS);
      if (body === null || this.view !== view) return;
      const updated = this.buffer?.setRequestBody(storeId, body) ?? null;
      if (updated === null) return;
      this.dirty.add(updated.id);
      this.recordInspectionRequest(updated);
      this.scheduleFlush();
    } catch (error) {
      this.log.debug('No se pudo leer el cuerpo JSON de la petición', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async captureResponseBody(
    storeId: string,
    requestId: string,
    mimeType: string | null,
    resourceType: string,
  ): Promise<void> {
    const mime = mimeType === null ? '' : mimeType.toLowerCase();
    const jsonMime = mime.includes('json');
    const apiCall = resourceType === 'XHR' || resourceType === 'Fetch';
    const textual = mime === '' || /json|text|javascript|x-www-form-urlencoded/.test(mime);
    if (!jsonMime && (!apiCall || !textual)) return;
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    try {
      const response = (await view.webContents.debugger.sendCommand('Network.getResponseBody', {
        requestId,
      })) as { body?: string; base64Encoded?: boolean };
      if (typeof response.body !== 'string') return;
      const text =
        response.base64Encoded === true
          ? Buffer.from(response.body, 'base64').toString('utf8')
          : response.body;
      const body = sanitizeJsonBody(text, MAX_BODY_CHARS);
      if (body === null || this.view !== view) return;
      const updated = this.buffer?.setResponseBody(storeId, body) ?? null;
      if (updated === null) return;
      this.dirty.add(updated.id);
      this.recordInspectionRequest(updated);
      this.scheduleFlush();
    } catch (error) {
      this.log.debug('No se pudo leer el cuerpo JSON de la respuesta', {
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private onLoadingFailed(params: CdpLoadingFailed): void {
    const current = this.pending.get(params.requestId);
    if (current === undefined || this.buffer === null) return;
    const reason = params.canceled === true ? 'Cancelada' : (params.errorText ?? 'Fallo de red');
    const failed = this.buffer.fail(
      current.storeId,
      reason,
      (params.timestamp - current.startedAt) * 1000,
    );
    this.pending.delete(params.requestId);
    this.redirects.delete(params.requestId);
    if (failed !== null) {
      this.dirty.add(failed.id);
      this.recordRequestActivity(failed);
      this.recordInspectionRequest(failed);
    }
    this.scheduleFlush();
  }

  private onConsoleApiCalled(params: CdpConsoleApiCalled): void {
    const args = Array.isArray(params.args) ? params.args : [];
    const text = args
      .map(remoteArgText)
      .filter((part) => part !== '')
      .join(' ');
    if (text.trim() === '') return;
    const location = frameLocation(params.stackTrace?.callFrames?.[0]);
    this.recordConsole({
      source: 'frontend',
      level: consoleApiLevel(params.type),
      text,
      url: location.url,
      line: location.line,
      column: location.column,
      at: consoleTime(params.timestamp),
    });
  }

  private onExceptionThrown(params: CdpExceptionThrown): void {
    const details = params.exceptionDetails;
    if (details === undefined) return;
    const description = details.exception?.description;
    const text =
      typeof description === 'string' && description.trim() !== ''
        ? description
        : (details.text ?? 'Excepción sin mensaje');
    const frame = frameLocation(details.stackTrace?.callFrames?.[0]);
    this.recordConsole({
      source: 'frontend',
      level: 'exception',
      text,
      url: details.url ?? frame.url,
      line: typeof details.lineNumber === 'number' ? details.lineNumber + 1 : frame.line,
      column: typeof details.columnNumber === 'number' ? details.columnNumber + 1 : frame.column,
      at: consoleTime(params.timestamp),
    });
  }

  private onLogEntryAdded(params: CdpLogEntryAdded): void {
    const entry = params.entry;
    if (entry === undefined || typeof entry.text !== 'string' || entry.text.trim() === '') return;
    if (entry.source === 'javascript') return;
    this.recordConsole({
      source: 'frontend',
      level: consoleLogLevel(entry.level),
      text: entry.text,
      url: typeof entry.url === 'string' && entry.url !== '' ? entry.url : null,
      line: typeof entry.lineNumber === 'number' && entry.lineNumber > 0 ? entry.lineNumber : null,
      at: consoleTime(entry.timestamp),
    });
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== null) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      this.flushRequests();
    }, FLUSH_INTERVAL_MS);
  }

  private flushRequests(): void {
    const buffer = this.buffer;
    if (buffer !== null && this.dirty.size > 0) {
      const requests: CapturedRequest[] = [];
      for (const id of this.dirty) {
        const request = buffer.get(id);
        if (request !== null) requests.push(request);
      }
      this.dirty.clear();
      this.state = { ...this.state, requestCount: buffer.count };
      if (requests.length > 0) {
        this.send({ type: 'requests', requests, requestCount: buffer.count });
        this.sendChromeState();
        this.markFlowDirty();
        this.scheduleDataPush('requests');
        this.jsonProvenanceDirty = true;
        if (this.inspectionEnabled) this.syncProvenanceView();
      }
    }
    this.flushActivity();
    this.flushConsole();
  }

  private flushActivity(): void {
    if (this.pendingActivity.length === 0) return;
    const activity = this.pendingActivity.splice(0, this.pendingActivity.length);
    this.send({ type: 'activity', activity });
  }

  private flushConsole(): void {
    if (this.pendingConsole.length === 0) return;
    const entries = this.pendingConsole.splice(0, this.pendingConsole.length);
    this.send({ type: 'console', entries });
  }

  private recordConsole(input: ConsoleInput): void {
    const text = input.text.replace(/\s+$/u, '');
    if (text.trim() === '') return;
    const entry: ConsoleEntry = {
      id: `con-${String(Date.now())}-${String(++this.consoleSequence)}`,
      at: input.at ?? Date.now(),
      source: input.source,
      level: input.level,
      text,
      url: input.url ?? null,
      file: input.file ?? null,
      line: input.line ?? null,
      column: input.column ?? null,
    };
    this.consoleEntries.push(entry);
    this.pendingConsole.push(entry);
    this.scheduleFlush();
  }

  private recordActivity(input: ActivityInput): void {
    const at = Date.now();
    const rawDetail =
      input.detail === undefined || input.detail === null
        ? null
        : input.detail.replace(/\s+/g, ' ').trim();
    const event: ActivityEvent = {
      id: `act-${String(at)}-${String(++this.activitySequence)}`,
      at,
      category: input.category,
      tone: input.tone ?? 'info',
      title: shorten(input.title, 180),
      detail:
        rawDetail === null || rawDetail === '' ? null : shorten(rawDetail, MAX_ACTIVITY_DETAIL),
      method: input.method ?? null,
      path: input.path ?? null,
      file: input.file ?? null,
      line: input.line ?? null,
    };
    this.activity.push(event);
    this.pendingActivity.push(event);
    this.scheduleFlush();
  }

  private clearActivity(): void {
    this.activity = [];
    this.pendingActivity = [];
    this.runtimeSqlActivitySeen.clear();
    this.runtimeJsonActivitySeen.clear();
    this.send({ type: 'activity-cleared' });
    this.clearConsole();
  }

  private clearConsole(): void {
    this.consoleEntries = [];
    this.pendingConsole = [];
    this.consoleSequence = 0;
    this.send({ type: 'console-cleared' });
  }

  private applyBounds(): void {
    const window = this.window ?? this.getWindow();
    if (this.view === null || window === null || window.isDestroyed()) return;
    const content = window.getContentBounds();
    const x = Math.max(0, Math.min(this.bounds.x, content.width));
    const y = Math.max(0, Math.min(this.bounds.y, content.height));
    const width = Math.max(0, Math.min(this.bounds.width, content.width - x));
    const height = Math.max(0, Math.min(this.bounds.height, content.height - y));
    this.applyHostLayout(x, y, width, height, this.bounds.visible && width > 0 && height > 0);
  }

  private syncCount(): void {
    if (this.buffer !== null) {
      this.state = { ...this.state, requestCount: this.buffer.count };
    }
  }

  private sendChromeState(): void {
    const view = this.view;
    if (this.chromeReady.size === 0 || view === null || view.webContents.isDestroyed()) return;
    this.syncCount();
    const contents = view.webContents;
    const rawUrl = contents.getURL();
    const url = maskUrl(
      rawUrl !== '' && rawUrl !== 'about:blank' ? rawUrl : (this.state.config?.frontend.url ?? ''),
    );
    const inspector = this.shellInspectorState();
    const chromeState: BrowserChromeState = {
      url,
      title: this.state.title ?? '',
      loading: this.state.loading,
      captureActive: this.state.captureActive,
      inspectionEnabled: this.state.inspectionEnabled,
      hoverTipPinned: this.preferences.provenanceActivation === 'always',
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      message: this.state.error,
      connected: this.state.connected,
      requestCount: this.state.requestCount,
      frontendLaunched: this.frontendLauncher?.isRunning() === true,
      backendLaunched: this.backendLauncher?.isRunning() === true,
      panelVisible: this.state.inspectionEnabled && !inspector.hidden,
      panelDetached: inspector.detached,
    };
    for (const chrome of this.chromeReady) {
      if (!chrome.isDestroyed()) chrome.send(BROWSER_CHROME_CHANNELS.state, chromeState);
    }
  }

  private emitState(): void {
    if (this.flowDirty && !this.state.loading) this.scheduleFlowRefresh();
    this.send({ type: 'state', state: { ...this.state } });
    this.sendChromeState();
  }

  private send(event: BrowserEvent): void {
    const window = this.window ?? this.getWindow();
    if (window === null || window.isDestroyed()) return;
    const contents = window.webContents;
    if (contents.isDestroyed()) return;
    contents.send(IPC_CHANNELS.browserEvent, event);
    this.options.broadcastBrowserEvent?.(event);
  }

  private teardownConnection(): boolean {
    this.pendingMapCloseAction = 'disconnect';
    if (this.mapDirtyPaths.length > 0 && this.inspectWindow.close()) return false;
    if (this.panelDirtyPaths.length > 0) {
      this.sendPanelCloseBlocked();
      return false;
    }
    this.inspectWindow.close();
    this.mapDirtyPaths = [];
    this.pendingMapCloseAction = null;
    this.securityGeneration += 1;
    this.firstPartyUrls.clear();
    const securityReport = this.security.reset();
    this.send({ type: 'security', report: securityReport });
    this.resetFlow();
    this.dismissCard();
    this.inspectionSession = null;
    this.hoverProvenanceCache.clear();
    this.clearProvenanceValues();
    this.lastRuntimeStatus = null;
    this.setShiftHeld(false);
    this.activitySequence = 0;

    const runtime = this.runtime;
    this.runtime = null;
    runtime?.dispose();
    this.panelRuntime = { ...OFF_RUNTIME };

    this.launchError = null;
    const frontendLauncher = this.frontendLauncher;
    this.frontendLauncher = null;
    frontendLauncher?.stop();
    const backendLauncher = this.backendLauncher;
    this.backendLauncher = null;
    backendLauncher?.stop();
    this.clearActivity();

    const inspector = this.inspector;
    this.inspector = null;
    inspector?.dispose();
    this.debuggerEnabled = false;
    this.debuggerGate = Promise.resolve();

    const view = this.view;
    this.view = null;
    this.observationDocument += 1;
    const panelView = this.panelView;
    this.panelView = null;
    this.panelDirtyPaths = [];
    this.panelCodeAction?.(false);
    this.panelCodeAction = null;
    this.buffer = null;
    this.pending.clear();
    this.redirects.clear();
    this.dirty.clear();
    if (this.flushTimer !== null) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    const chromeWindow = this.chromeWindow;
    const chromeView = this.chromeView;
    const inspectorWindow = this.inspectorWindow;
    this.chromeWindow = null;
    this.chromeView = null;
    this.chromeReady.clear();
    this.inspectorWindow = null;
    this.inspectorWindowReattaching = true;
    const host = chromeWindow ?? this.window ?? this.getWindow();
    const panelHost = inspectorWindow ?? host;

    if (panelView !== null) {
      if (panelHost !== null && !panelHost.isDestroyed()) {
        try {
          panelHost.contentView.removeChildView(panelView);
        } catch {
          this.log.warn('No se pudo retirar el panel de inspección');
        }
      }
    }
    this.panel.dispose();
    if (inspectorWindow !== null && !inspectorWindow.isDestroyed()) inspectorWindow.destroy();
    if (this.shellInspectorState().detached) this.options.onInspectorClosed?.();

    if (view !== null) {
      try {
        if (view.webContents.debugger.isAttached()) view.webContents.debugger.detach();
      } catch {
        this.log.warn('No se pudo desadjuntar el depurador CDP');
      }
      if (host !== null && !host.isDestroyed()) {
        try {
          host.contentView.removeChildView(view);
        } catch {
          this.log.warn('No se pudo retirar la vista del navegador');
        }
      }
      try {
        if (!view.webContents.isDestroyed()) {
          view.webContents.close({ waitForBeforeUnload: false });
        }
      } catch {
        this.log.warn('No se pudo cerrar la vista del navegador');
      }
    }

    if (chromeView !== null) {
      try {
        if (host !== null && !host.isDestroyed()) host.contentView.removeChildView(chromeView);
      } catch {
        this.log.warn('No se pudo retirar la barra integrada del navegador');
      }
      if (!chromeView.webContents.isDestroyed()) {
        chromeView.webContents.close({ waitForBeforeUnload: false });
      }
    }
    if (chromeWindow !== null && !chromeWindow.isDestroyed()) {
      chromeWindow.destroy();
    }
    this.inspectorWindowReattaching = false;
    return true;
  }
}
