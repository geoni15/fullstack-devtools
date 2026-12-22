import { createHash } from 'node:crypto';
import { basename, isAbsolute } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import {
  BdtError,
  type BrowserSnapshot,
  type FlowNode,
  type InspectionCard,
  type InspectionCodeBlock,
} from '@bdt/protocol';
import type { BrowserController } from '../browser/controller';
import { readCodeBlock } from '../browser/source-snippet';
import type { MapToolBridge } from '../map-tool-bridge';
import type { ShellManager } from '../shell';
import type { WorkspaceService } from '../workspace';
import {
  compact,
  messageSchema,
  type Action,
  type BranchItem,
  type ObservationResult,
  type Page,
} from './contract';

const ROOTS = [
  { id: 'html', name: 'HTML' },
  { id: 'selected', name: 'Elemento inspeccionado' },
  { id: 'map', name: 'Mapa' },
  { id: 'diagnostics', name: 'Diagnóstico' },
];
const TYPES = {
  file: 'Archivos',
  structure: 'Estructura',
  asset: 'Recursos',
  element: 'Elementos',
  handler: 'Manejadores',
  request: 'Peticiones',
  route: 'Rutas',
  function: 'Funciones',
  query: 'Consultas',
  table: 'Tablas',
  database: 'Bases de datos',
};
const CATEGORIES = {
  html: 'HTML/CSS',
  frontend: 'Frontend',
  backend: 'Backend',
  json: 'JSON y peticiones',
  sql: 'SQL',
};

function item(id: string, name: string): BranchItem {
  return { id, name: compact(name) ?? id };
}

function list(branch: string, items: BranchItem[], options: Page): ObservationResult {
  const signature = createHash('sha256')
    .update(JSON.stringify([branch, items.map(({ id }) => id)]))
    .digest('base64url')
    .slice(0, 18);
  const [start, limit] = range(options, signature, items.length);
  const visible = items.slice(start, start + limit);
  return {
    branch,
    items: visible,
    total: items.length,
    ...continuation(start + visible.length, items.length, signature),
  };
}

function range(options: Page, signature: string, length: number): [number, number] {
  const limit = options.limit ?? 8;
  if (options.cursor === undefined) return [0, limit];
  const [offset, id] = options.cursor.split('.');
  const start = Number(offset);
  if (id !== signature || !Number.isSafeInteger(start) || start < 0 || start >= length) {
    throw new Error('El cursor caducó. Vuelve a abrir la rama sin cursor.');
  }
  return [start, limit];
}

function continuation(end: number, length: number, signature: string) {
  return end >= length ? {} : { more: length - end, cursor: `${end}.${signature}` };
}

function route(path: string | null): string | undefined {
  return compact(path?.split(/[?#]/, 1)[0]);
}

function requestName(request: { method: string; path: string; statusCode: number | null }): string {
  return `${request.method} ${route(request.path) ?? '/'}${request.statusCode === null ? '' : ` → ${request.statusCode}`}`;
}

function observedAfter(before: BrowserSnapshot, after: BrowserSnapshot) {
  const requests = new Map(before.requests.map(({ id, outcome }) => [id, outcome]));
  const consoleIds = new Set(before.consoleEntries.map(({ id }) => id));
  const observed = [
    ...after.requests
      .filter(({ id, outcome }) => requests.get(id) !== outcome)
      .map((request) => item(`request:${request.id}`, requestName(request))),
    ...after.consoleEntries
      .filter(({ id }) => !consoleIds.has(id))
      .map((entry) => item(`console:${entry.id}`, `${entry.source} · ${entry.level}`)),
  ];
  return observed.length === 0
    ? undefined
    : { items: observed.slice(0, 3), total: observed.length };
}

function logText(value: string | null): string | undefined {
  return compact(
    value
      ?.replace(/\b(?:https?:\/\/)[^\s"'<>]+/gi, (url) => url.split(/[?#]/, 1)[0] ?? '')
      .replace(
        /\b(?:authorization|cookie|set-cookie|x-api-key|password|token|secret|jwt|session)\b[^\r\n]*/gi,
        '[oculto]',
      ),
    360,
  );
}

export class DesktopObservations {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly browser: BrowserController,
    private readonly workspace: WorkspaceService,
    private readonly mapTools: MapToolBridge,
    private readonly shell: ShellManager,
    private readonly onActivity: (message: string) => void,
    private readonly showMap: (nodeId?: string) => Promise<void>,
    private readonly showApplication: () => Promise<void>,
  ) {}

  dispatch(raw: unknown, isActive: () => boolean): Promise<unknown> {
    const next = this.queue.then(() =>
      isActive() ? this.handle(raw) : { error: 'El acceso MCP fue cerrado.' },
    );
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async handle(raw: unknown): Promise<ObservationResult> {
    const parsed = messageSchema.safeParse(raw);
    if (!parsed.success) return { error: 'Argumentos no válidos.' };
    try {
      const { tool, input } = parsed.data;
      if ((tool === 'explore' && (input.branch === 'map' || input.branch?.startsWith('map/'))) ||
          (tool === 'act' && input.action === 'view' && input.view === 'map')) {
        await this.showMap();
      }
      if ((tool === 'detail' || tool === 'explore') && (tool === 'detail' ? input.id : input.branch)?.startsWith('node:')) {
        const reference = tool === 'detail' ? input.id : input.branch;
        if (reference !== undefined) await this.showMap(reference.slice(5));
      }
      if (tool === 'detail' && (input.id.startsWith('edge:') || input.id.startsWith('interaction:'))) {
        const graph = this.mapTools.getObservationState().map.snapshot;
        const [kind, id] = splitReference(input.id);
        const node = kind === 'edge' ? graph?.edges.find((edge) => edge.id === id)?.to : graph?.interactions.find((event) => event.id === id)?.nodeId;
        if (node !== undefined) await this.showMap(node);
      }
      if (tool === 'act' && input.action === 'focus' && input.id?.startsWith('node:')) {
        await this.showMap(input.id.slice(5));
      }
      if (tool === 'explore') this.onActivity(`Explorando ${input.branch ?? 'la sesión'}`);
      else if (tool === 'detail') this.onActivity('Consultando detalle y evidencia');
      else {
        const labels: Record<Action['action'], string> = {
          start: 'Abriendo la sesión', open_project: 'Abriendo proyecto', connect: 'Conectando aplicación',
          reload: 'Recargando aplicación', inspection: 'Cambiando inspección', view: 'Cambiando vista',
          select: 'Inspeccionando elemento', focus: 'Enfocando nodo', click: 'Pulsando elemento', fill: 'Escribiendo en un campo',
        };
        this.onActivity(labels[input.action]);
      }
      if (tool === 'explore') return await this.explore(input.branch, input);
      if (tool === 'detail') return await this.detail(input.id, input);
      return await this.act(input);
    } catch (error) {
      return {
        error: logText(error instanceof Error ? error.message : null) ?? 'La operación falló.',
        ...(error instanceof BdtError ? { code: error.code } : {}),
      };
    }
  }

  private status() {
    const state = this.browser.getState();
    const { card, runtime } = this.browser.getInspectionObservation();
    const { map, selectedNodeId } = this.mapTools.getObservationState();
    const root = this.workspace.getRootPath();
    return {
      project: root === null ? null : basename(root),
      view: this.shell.getState().view,
      connected: state.connected,
      loading: state.loading,
      inspection: state.inspectionEnabled,
      network: state.captureActive,
      requests: state.requestCount,
      nodeInspector: runtime,
      selection: card === null ? null : `selection:${card.id}`,
      map: map.building ? 'building' : map.error ? 'error' : map.open ? 'open' : 'closed',
      mapSelection: selectedNodeId === null ? null : `node:${selectedNodeId}`,
      browserError: logText(state.error),
    };
  }

  private domId(id: string): number {
    const match = /^dom:(\d+):(\d+)$/.exec(id);
    const document = this.browser.getInspectionObservation().document;
    const node = Number(match?.[2]);
    if (Number(match?.[1]) !== document || !Number.isSafeInteger(node) || node <= 0) {
      throw new Error('El documento cambió. Vuelve a abrir HTML.');
    }
    return node;
  }

  private async explore(branch = 'session', options: Page): Promise<ObservationResult> {
    if (branch === 'session') return { ...this.status(), ...list(branch, ROOTS, options) };
    if (branch === 'html' || branch.startsWith('dom:')) {
      const document = this.browser.getInspectionObservation().document;
      const tree = await this.browser.inspectionCodeTree(
        branch === 'html' ? undefined : this.domId(branch),
      );
      if (document !== this.browser.getInspectionObservation().document)
        throw new Error('El documento cambió. Vuelve a abrir HTML.');
      const items = tree.nodes.map((node) => ({
        ...item(`dom:${document}:${node.id}`, node.name.toLowerCase()),
        children: node.childNodeCount || undefined,
        label: compact(
          node.attributes.find(({ name }) => name === 'id' || name === 'aria-label')?.value,
          64,
        ),
      }));
      return list(branch, items, options);
    }
    const card = this.browser.getInspectionObservation().card;
    if (branch === 'selected') {
      return card === null
        ? { branch, items: [], note: 'Selecciona un elemento en HTML o desde el inspector.' }
        : list(branch, [item(`selection:${card.id}`, `<${card.element.tag}>`)], options);
    }
    if (branch.startsWith('selection:'))
      return this.selectionBranch(branch, this.currentCard(branch), options);
    if (branch.startsWith('diagnostics')) return this.diagnosticBranch(branch, options);
    return this.mapBranch(branch, options);
  }

  private currentCard(reference: string): InspectionCard {
    const card = this.browser.getInspectionObservation().card;
    if (
      card === null ||
      !(reference === `selection:${card.id}` || reference.startsWith(`selection:${card.id}/`))
    ) {
      throw new Error('La selección cambió. Abre la rama Elemento inspeccionado.');
    }
    return card;
  }

  private selectionBranch(branch: string, card: InspectionCard, options: Page): ObservationResult {
    const base = `selection:${card.id}`;
    if (branch === base)
      return list(
        branch,
        [
          ...Object.entries(CATEGORIES).map(([key, name]) => item(`${base}/${key}`, name)),
          item(`${base}/map`, 'Nodos de la misma traza en el mapa'),
        ],
        options,
      );
    const entries: Record<string, BranchItem[]> = {
      html: [item(`${base}/html/element`, `<${card.element.tag}>`)],
      frontend:
        card.handler === null
          ? []
          : [item(`${base}/frontend/handler`, card.handler.name ?? card.handler.event)],
      backend:
        card.backend === null
          ? []
          : [
              item(
                `${base}/backend/route`,
                `${card.backend.method} ${route(card.backend.routePath)}`,
              ),
            ],
      json: card.requests.map((request) =>
        item(`${base}/json/${request.id}`, requestName(request)),
      ),
      sql: card.queries.map((query) =>
        item(
          `${base}/sql/${query.id}`,
          `${query.operation} ${[...query.tablesRead, ...query.tablesWritten].join(', ')}`.trim(),
        ),
      ),
      map: (this.mapTools.getObservationState().map.snapshot?.nodes ?? [])
        .filter((node) => node.traceIds.includes(card.id))
        .map((node) => item(`node:${node.id}`, this.nodeName(node))),
    };
    const items = entries[branch.slice(base.length + 1)];
    if (items === undefined) throw new Error('Usa detail para abrir este ítem.');
    return {
      ...list(branch, items, options),
      ...(items.length
        ? {}
        : {
            note: 'Sin evidencia asociada en esta categoría.',
            selectionStatus: card.status,
            nodeInspector: this.browser.getInspectionObservation().runtime,
          }),
    };
  }

  private diagnosticBranch(branch: string, options: Page): ObservationResult {
    const snapshot = this.browser.getSnapshot();
    if (branch === 'diagnostics')
      return list(
        branch,
        [
          item('diagnostics/startup', 'Arranque y conexión'),
          item('diagnostics/console', 'Consola'),
          item('diagnostics/network', 'Red'),
          item('diagnostics/capture', 'Captura y grafo'),
        ],
        options,
      );
    if (branch === 'diagnostics/console') {
      return list(
        branch,
        snapshot.consoleEntries
          .toReversed()
          .map((entry) =>
            item(
              `console:${entry.id}`,
              `${entry.source} · ${entry.level}${entry.file ? ` · ${basename(entry.file)}:${entry.line ?? '?'}` : ''}`,
            ),
          ),
        options,
      );
    }
    if (branch === 'diagnostics/network') {
      return list(
        branch,
        snapshot.requests
          .toReversed()
          .map((request) => item(`request:${request.id}`, requestName(request))),
        options,
      );
    }
    if (branch === 'diagnostics/startup') {
      const events = snapshot.activity.filter(
        (entry) => entry.category === 'backend' || entry.category === 'frontend',
      );
      return {
        ...this.status(),
        ...list(
          branch,
          events.toReversed().map((entry) => item(`activity:${entry.id}`, entry.title)),
          options,
        ),
      };
    }
    if (branch === 'diagnostics/capture') {
      const { map, json } = this.mapTools.getObservationState();
      const sql = map.sqlCapture;
      return {
        ...this.status(),
        revision: map.snapshot?.revision,
        nodes: map.snapshot?.nodes.length,
        links: map.snapshot?.edges.length,
        sql: sql && { active: sql.ok, executions: sql.executions, error: logText(sql.error) },
        json: json.capture && {
          active: json.capture.ok,
          movements: json.capture.movements,
          error: logText(json.capture.error),
        },
        items: [
          item('map/unlinked', 'Nodos sin aristas'),
          item('map/containment', 'Nodos enlazados solo por contención'),
        ],
      };
    }
    throw new Error('Rama de diagnóstico no disponible.');
  }

  private mapBranch(branch: string, options: Page): ObservationResult {
    const { map } = this.mapTools.getObservationState();
    const snapshot = map.snapshot;
    if (branch === 'map')
      return {
        revision: snapshot?.revision,
        state: this.status().map,
        mapError: logText(map.error),
        ...list(
          branch,
          [
            item('map/interactions', 'Interacciones'),
            item('map/unlinked', 'Nodos sin aristas'),
            item('map/containment', 'Nodos enlazados solo por contención'),
            ...Object.entries(TYPES).map(([key, name]) => item(`map/type/${key}`, name)),
          ],
          options,
        ),
      };
    if (snapshot === null)
      return {
        branch,
        items: [],
        note: 'Abre el mapa con la inspección activa y espera a que termine de construirse.',
      };
    if (branch === 'map/interactions')
      return list(
        branch,
        snapshot.interactions
          .toReversed()
          .map((event) => item(`interaction:${event.id}`, `${event.event} · ${event.key}`)),
        options,
      );
    const nodeItem = (node: FlowNode) => item(`node:${node.id}`, this.nodeName(node));
    if (branch.startsWith('map/type/'))
      return list(
        branch,
        snapshot.nodes.filter((node) => node.type === branch.slice(9)).map(nodeItem),
        options,
      );
    if (branch === 'map/unlinked') {
      const connected = new Set(snapshot.edges.flatMap(({ from, to }) => [from, to]));
      return list(
        branch,
        snapshot.nodes.filter(({ id }) => !connected.has(id)).map(nodeItem),
        options,
      );
    }
    if (branch === 'map/containment') {
      const contained = new Set<string>();
      const linked = new Set<string>();
      for (const { type, from, to } of snapshot.edges) {
        const nodes = type === 'CONTAINS' ? contained : linked;
        nodes.add(from);
        nodes.add(to);
      }
      return list(
        branch,
        snapshot.nodes.filter(({ id }) => contained.has(id) && !linked.has(id)).map(nodeItem),
        options,
      );
    }
    if (branch.startsWith('related:')) {
      const node = snapshot.nodes.find(({ id }) => id === branch.slice(8));
      if (node === undefined) throw new Error('El nodo ya no está en el mapa.');
      return list(
        branch,
        [
          ...node.requestIds.map((request) => item(`request:${request}`, 'Petición capturada')),
          ...(node.jsonMovements ?? []).map((movement) =>
            item(
              `movement:${movement.id}`,
              `${movement.kind} ${route(movement.path) ?? ''}`.trim(),
            ),
          ),
        ],
        options,
      );
    }
    if (branch.startsWith('node:')) {
      const id = branch.slice(5);
      if (!snapshot.nodes.some((node) => node.id === id))
        throw new Error('El nodo ya no está en el mapa.');
      const adjacent = snapshot.edges.filter(({ from, to }) => from === id || to === id);
      const titles = new Map(snapshot.nodes.map((node) => [node.id, this.nodeName(node)]));
      return list(
        branch,
        adjacent.map((edge) =>
          item(
            `edge:${edge.id}`,
            `${edge.type} · ${titles.get(edge.from === id ? edge.to : edge.from) ?? '?'}`,
          ),
        ),
        options,
      );
    }
    throw new Error('Rama desconocida. Abre la sesión para ver las ramas disponibles.');
  }

  private async detail(id: string, options: Page): Promise<ObservationResult> {
    if (id.startsWith('selection:')) return this.selectionDetail(id, this.currentCard(id), options);
    if (id.startsWith('dom:')) {
      const detail = await this.browser.inspectionCodeDetail(this.domId(id));
      this.domId(id);
      return {
        id,
        jsPath: compact(detail.jsPath, 200),
        style: detail.computedStyles.slice(0, 12),
        note: 'Selecciona el nodo con act para abrir la evidencia asociada.',
      };
    }
    const browser = this.browser.getSnapshot();
    if (id.startsWith('request:')) {
      const request = browser.requests.find((entry) => entry.id === id.slice(8));
      if (request !== undefined)
        return {
          id,
          name: requestName(request),
          origin: request.origin,
          outcome: request.outcome,
          ms: request.durationMs,
          error: logText(request.error),
          at: request.wallStartedAt,
          evidence: 'RUNTIME',
        };
    }
    if (id.startsWith('console:')) {
      const entry = browser.consoleEntries.find((value) => value.id === id.slice(8));
      if (entry !== undefined)
        return {
          id,
          message: logText(entry.text),
          source: entry.source,
          level: entry.level,
          at: entry.at,
          file: entry.file === null ? undefined : basename(entry.file),
          line: entry.line,
        };
    }
    if (id.startsWith('activity:')) {
      const entry = browser.activity.find((value) => value.id === id.slice(9));
      if (entry !== undefined)
        return {
          id,
          title: compact(entry.title),
          message: logText(entry.detail),
          tone: entry.tone,
          at: entry.at,
        };
    }
    const { map, json } = this.mapTools.getObservationState();
    const graph = map.snapshot;
    const [kind, target] = splitReference(id);
    if (kind === 'movement') {
      const movement = json.movements.find((entry) => entry.id === target);
      if (movement !== undefined)
        return {
          id,
          type: movement.kind,
          method: movement.method,
          path: route(movement.path),
          at: movement.at,
          status: movement.status,
          evidence: 'RUNTIME',
        };
    }
    if (kind === 'edge') {
      const edge = graph?.edges.find((value) => value.id === target);
      if (edge !== undefined)
        return {
          id,
          type: edge.type,
          from: `node:${edge.from}`,
          to: `node:${edge.to}`,
          evidence: edge.evidence,
          confidence: edge.correlation,
          note: logText(edge.note),
        };
    }
    if (kind === 'interaction') {
      const event = graph?.interactions.find((value) => value.id === target);
      if (event !== undefined)
        return {
          id,
          event: event.event,
          at: event.at,
          node: `node:${event.nodeId}`,
          submitter: event.submitterNodeId === null ? undefined : `node:${event.submitterNodeId}`,
          evidence: 'RUNTIME',
        };
    }
    if (kind === 'node') {
      const node = graph?.nodes.find((value) => value.id === target);
      if (node !== undefined) {
        const adjacent =
          graph?.edges.filter(({ from, to }) => from === target || to === target) ?? [];
        const related = [
          ...node.requestIds.map((request) => item(`request:${request}`, 'Petición capturada')),
          ...(node.jsonMovements ?? []).map((movement) =>
            item(
              `movement:${movement.id}`,
              `${movement.kind} ${route(movement.path) ?? ''}`.trim(),
            ),
          ),
        ];
        return {
          id,
          type: node.type,
          name: this.nodeName(node),
          file: node.file,
          line: node.line,
          evidence: node.evidence,
          links: adjacent.length,
          containmentLinks: adjacent.filter(({ type }) => type === 'CONTAINS').length,
          related: related.length ? `related:${target}` : undefined,
          note: logText(node.note),
          ...this.source(id, node.file, node.line, node.endLine, options),
        };
      }
    }
    throw new Error('El ítem ya no está disponible. Vuelve a abrir su rama.');
  }

  private nodeName(node: FlowNode): string {
    if (node.type === 'query')
      return (
        compact(
          `${node.operation ?? 'SQL'} ${[...(node.tablesRead ?? []), ...(node.tablesWritten ?? [])].join(', ')}`.trim(),
        ) ?? 'SQL'
      );
    return compact(node.title) ?? node.type;
  }

  private selectionDetail(id: string, card: InspectionCard, options: Page): ObservationResult {
    const base = `selection:${card.id}`;
    const [category, ...parts] = id.slice(base.length + 1).split('/');
    const key = parts.join('/');
    if (id === base)
      return {
        id,
        tag: card.element.tag,
        status: card.status,
        level: card.level,
        evidence: card.evidence,
        note: logText(card.note),
      };
    if (category === 'html' && key === 'element') {
      const element = card.elementInfo;
      return {
        id,
        tag: card.element.tag,
        selector: compact(card.element.selector, 200),
        text: /^(?:input|textarea|script|style)$/i.test(card.element.tag)
          ? undefined
          : compact(element?.text ?? card.element.text, 140),
        attributes: element?.attributes.slice(0, 16).map(({ name }) => name),
        styles: element?.styles
          .slice(0, 12)
          .map(({ name, value }) => ({ name, value: compact(value, 80) })),
        evidence: 'RUNTIME',
      };
    }
    if (category === 'frontend' && key === 'handler' && card.handler !== null) {
      const handler = card.handler;
      return {
        id,
        name: handler.name,
        line: handler.line,
        evidence: card.evidence,
        note: logText(handler.note),
        ...this.code(id, handler.code, options),
      };
    }
    if (category === 'backend' && key === 'route' && card.backend !== null) {
      const backend = card.backend;
      return {
        id,
        name: backend.handlerName,
        route: route(backend.routePath),
        file: backend.file,
        line: backend.line,
        evidence: 'STATIC',
        ...(card.execution === null ? {} : { execution: 'RUNTIME' }),
        note: logText(backend.note),
        ...this.code(id, backend.code, options),
      };
    }
    if (category === 'json') {
      const request = card.requests.find((value) => value.id === key);
      if (request !== undefined)
        return {
          id,
          name: requestName(request),
          correlation: request.correlation,
          phase: request.phase,
          outcome: request.outcome,
          evidence: 'RUNTIME',
          request: `request:${request.id}`,
        };
    }
    if (category === 'sql') {
      const query = card.queries.find((value) => value.id === key);
      if (query !== undefined) {
        const graphNode = this.mapTools
          .getObservationState()
          .map.snapshot?.nodes.find(
            (node) => node.type === 'query' && (node.id === key || node.id === `query:${key}`),
          );
        return {
          id,
          operation: query.operation,
          tablesRead: query.tablesRead.slice(0, 16),
          tablesWritten: query.tablesWritten.slice(0, 16),
          line: query.line,
          evidence: query.status === 'observed' ? 'RUNTIME' : 'STATIC',
          note: logText(query.note),
          ...(query.status === 'possible' ? { sql: compact(query.sql, 650) } : {}),
          graph: graphNode === undefined ? undefined : `node:${graphNode.id}`,
        };
      }
    }
    throw new Error('El ítem cambió. Vuelve a abrir la categoría.');
  }

  private source(
    id: string,
    file: string | null,
    start: number | null,
    end: number | null,
    options: Page,
  ): ObservationResult {
    const root = this.workspace.getRootPath();
    if (
      root === null ||
      file === null ||
      start === null ||
      isAbsolute(file) ||
      /^\.env(?:\.|$)/i.test(basename(file))
    )
      return {};
    const length = Math.max(start, end ?? start) - start + 1;
    const signature = createHash('sha256')
      .update(JSON.stringify([id, root, file, start, end]))
      .digest('base64url')
      .slice(0, 18);
    const [offset, limit] = range(options, signature, length);
    try {
      const block = readCodeBlock(root, file, start + offset, start + length - 1, {
        maxLines: Math.min(12, limit),
      });
      const next = offset + block.lines.length;
      return {
        source: {
          file: block.file,
          lines: block.lines,
          ...(next === offset ? { note: block.note } : continuation(next, length, signature)),
        },
      };
    } catch {
      return { source: { note: 'El archivo de origen no está disponible dentro del proyecto.' } };
    }
  }

  private code(id: string, block: InspectionCodeBlock | null, options: Page): ObservationResult {
    if (block === null) return {};
    if (/^\.env(?:\.|$)/i.test(basename(block.file))) return {};
    const signature = createHash('sha256')
      .update(JSON.stringify([id, block.file, block.lines]))
      .digest('base64url')
      .slice(0, 18);
    const [offset, limit] = range(options, signature, block.lines.length);
    const lines = block.lines.slice(offset, offset + Math.min(12, limit));
    return {
      source: {
        file: block.file,
        lines,
        partial: block.truncated || undefined,
        ...continuation(offset + lines.length, block.lines.length, signature),
      },
    };
  }

  private async act(input: Action): Promise<ObservationResult> {
    const before = this.status();
    const observe = input.action === 'click' || input.action === 'fill';
    const capturedBefore = observe ? this.browser.getSnapshot() : null;
    switch (input.action) {
      case 'open_project': {
        if (input.path === undefined || !isAbsolute(input.path))
          throw new Error('Indica una ruta absoluta al proyecto local.');
        await this.workspace.open(input.path);
        break;
      }
      case 'connect': {
        if (input.frontend === undefined || input.backend === undefined)
          throw new Error('Indica los orígenes locales del frontend y del backend.');
        await this.browser.configure({
          frontendUrl: input.frontend,
          backendUrl: input.backend,
          mode: 'window',
          nodeInspectorPort: input.port ?? null,
          backendLaunch: null,
        });
        break;
      }
      case 'reload':
        this.browser.reload();
        break;
      case 'inspection': {
        if (input.enabled === undefined)
          throw new Error('Indica si quieres activar la inspección.');
        this.browser.setInspection(input.enabled);
        break;
      }
      case 'view': {
        if (input.view === undefined) throw new Error('Indica la vista de destino.');
        await this.shell.setView(input.view);
        break;
      }
      case 'focus': {
        if (!input.id?.startsWith('node:') || !this.mapTools.focusObservedNode(input.id.slice(5)))
          throw new Error('El nodo del mapa ya no está disponible.');
        break;
      }
      case 'select':
        await this.showApplication();
        await this.browser.inspectionCodeSelect(this.domId(input.id ?? ''));
        break;
      case 'click':
      case 'fill': {
        if (input.action === 'fill' && input.text === undefined)
          throw new Error('Indica el texto del campo.');
        await this.showApplication();
        await this.browser.inspectionCodeCommand({ action: 'highlight', nodeId: this.domId(input.id ?? '') });
        try {
          await delay(700);
          await this.browser.interactWithInspectedPage(
            input.action,
            this.domId(input.id ?? ''),
            input.text,
          );
        } finally {
          await this.browser.inspectionCodeCommand({ action: 'clear-highlight' }).catch(() => undefined);
        }
        break;
      }
      case 'start':
        return { action: input.action, session: 'attached', ...before };
    }
    const waitMs = input.waitMs ?? (input.action === 'click' ? 450 : 0);
    if (observe && waitMs > 0) await delay(waitMs);
    const after = this.status();
    return {
      action: input.action,
      ok: true,
      observedAfter:
        capturedBefore === null
          ? undefined
          : observedAfter(capturedBefore, this.browser.getSnapshot()),
      changed: Object.fromEntries(
        Object.entries(after)
          .filter(([key, value]) => before[key as keyof typeof before] !== value)
          .map(([key, value]) => [key, value ?? null]),
      ),
    };
  }
}

function splitReference(id: string): [string, string] {
  const separator = id.indexOf(':');
  return [id.slice(0, separator), id.slice(separator + 1)];
}
