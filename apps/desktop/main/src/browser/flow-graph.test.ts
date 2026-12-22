import { describe, expect, it } from 'vitest';
import { buildFlowSnapshot, type FlowRuntimeSql } from './flow-graph';
import type { FlowTrace, FlowTraceHandler, FlowTraceQuery } from './flow-ledger';
import type { PageControl, PageElementRef } from './page-inventory';
import type { RuntimeHandlerLink } from './runtime-handler-ledger';
import type { RuntimeProvenanceLink } from './runtime-link-ledger';
import type { CapturedRequest, FlowSnapshot, InspectionSqlResult } from '@bdt/protocol';
import type { StaticRoute } from '@bdt/routes-index';

function control(
  overrides: Pick<PageControl, 'key' | 'kind' | 'tag' | 'selector' | 'pageUrl'> &
    Partial<PageControl>,
): PageControl {
  return {
    text: null,
    role: null,
    ariaLabel: null,
    inputType: null,
    name: null,
    href: null,
    formAction: null,
    formMethod: null,
    formKey: null,
    formSelector: null,
    disabled: false,
    visible: true,
    handlers: [],
    ...overrides,
  };
}

describe('buildFlowSnapshot file grouping', () => {
  it('crea un nodo por archivo y cuelga de él el documento y los recursos', () => {
    const pageUrl = 'http://localhost:5173/';
    const document = control({
      key: 'doc',
      kind: 'page',
      tag: 'document',
      selector: 'document',
      pageUrl,
      text: 'Demo',
    });
    const html = control({
      key: 'html',
      kind: 'structure',
      tag: 'html',
      selector: 'html:nth-of-type(1)',
      pageUrl,
      text: 'html',
    });
    const stylesheet = control({
      key: 'css',
      kind: 'asset',
      tag: 'link',
      selector: 'html:nth-of-type(1)>head:nth-of-type(1)>link:nth-of-type(1)',
      pageUrl,
      text: 'app.css',
      href: 'http://localhost:5173/src/app.css',
      role: 'stylesheet',
    });

    const snapshot = buildFlowSnapshot({
      traces: [],
      requests: [],
      routes: [],
      databases: [],
      revision: 1,
      frontend: null,
      workspaceOpen: true,
      workspaceFiles: ['index.html', 'src/app.css'],
      inventory: [document, html, stylesheet],
      interactions: [],
      references: [],
      occurrences: [],
      runtimeLinks: [],
      runtimeHandlers: [],
    });

    const htmlFile = snapshot.nodes.find((node) => node.id === 'file:index.html');
    const cssFile = snapshot.nodes.find((node) => node.id === 'file:src/app.css');
    expect(htmlFile?.type).toBe('file');
    expect(htmlFile?.file).toBe('index.html');
    expect(cssFile?.type).toBe('file');
    expect(cssFile?.file).toBe('src/app.css');
    expect(snapshot.stats.files).toBe(2);

    expect(
      snapshot.edges.some(
        (edge) =>
          edge.type === 'CONTAINS' && edge.from === 'file:index.html' && edge.to === 'element:doc',
      ),
    ).toBe(true);
    expect(
      snapshot.edges.some(
        (edge) =>
          edge.type === 'CONTAINS' && edge.from === 'file:src/app.css' && edge.to === 'asset:css',
      ),
    ).toBe(true);
  });
});

function elementRef(
  overrides: Partial<PageElementRef> & Pick<PageElementRef, 'key'>,
): PageElementRef {
  return {
    pageUrl: 'http://localhost:5173/',
    selector: 'span.price',
    kind: 'interactive',
    tag: 'span',
    text: 'RD$1.00',
    role: null,
    ariaLabel: null,
    inputType: null,
    name: null,
    href: null,
    formAction: null,
    formMethod: null,
    formKey: null,
    formSelector: null,
    disabled: false,
    visible: true,
    ...overrides,
  };
}

describe('buildFlowSnapshot interacciones', () => {
  it('proyecta IDs estables aunque cambie el orden cronológico', () => {
    const later = {
      id: 'interaction:1',
      key: 'later',
      event: 'click' as const,
      at: 200,
      submitterKey: null,
    };
    const earlier = {
      id: 'interaction:2',
      key: 'earlier',
      event: 'click' as const,
      at: 100,
      submitterKey: null,
    };
    const build = (occurrences: (typeof later)[]) =>
      buildFlowSnapshot({
        traces: [],
        requests: [],
        routes: [],
        databases: [],
        revision: 1,
        frontend: null,
        workspaceOpen: false,
        inventory: [],
        interactions: [],
        references: [],
        occurrences,
        runtimeLinks: [],
        runtimeHandlers: [],
      }).interactions;

    expect(build([later]).map((occurrence) => occurrence.id)).toEqual(['interaction:1']);
    expect(build([earlier, later]).map((occurrence) => occurrence.id)).toEqual([
      'interaction:2',
      'interaction:1',
    ]);
  });
});

function capturedRequest(
  overrides: Partial<CapturedRequest> & Pick<CapturedRequest, 'id'>,
): CapturedRequest {
  return {
    method: 'GET',
    url: 'http://localhost:3000/api/products',
    host: 'localhost:3000',
    path: '/api/products',
    resourceType: 'Fetch',
    origin: 'backend',
    outcome: 'finished',
    statusCode: 200,
    mimeType: 'application/json',
    startedAt: 1000,
    wallStartedAt: 1000,
    durationMs: 20,
    error: null,
    initiator: null,
    headers: {},
    responseHeaders: {},
    requestBody: null,
    responseBody: null,
    ...overrides,
  };
}

const productsRoute: StaticRoute = {
  method: 'GET',
  path: '/api/products',
  handlerName: 'getProducts',
  file: 'src/api/products.ts',
  line: 5,
  endLine: 20,
  routeLine: 5,
  framework: 'express',
  resolved: true,
  note: null,
  sqlSites: [],
};

const staticSqlRoute: StaticRoute = {
  ...productsRoute,
  sqlSites: [
    {
      id: 'sql-products',
      line: 10,
      column: 4,
      method: 'query',
      objectName: 'db',
      sql: 'SELECT price FROM products',
      dynamic: false,
      note: 'Sitio SQL estático.',
    },
  ],
};

function capturedSql(overrides: Partial<FlowRuntimeSql>): FlowRuntimeSql {
  return {
    sql: 'SELECT price FROM products',
    driver: 'pg',
    observedAt: 1500,
    count: 1,
    file: 'src/services/products.ts',
    line: 42,
    column: 3,
    operation: 'select',
    tablesRead: ['products'],
    tablesWritten: [],
    columns: [],
    dialect: 'postgres',
    parse: 'ast',
    selectStar: false,
    result: null,
    ...overrides,
  };
}

const handlerUrl = 'http://localhost:5173/src/products.ts';

function runtimeHandler(overrides: Partial<RuntimeHandlerLink> = {}): RuntimeHandlerLink {
  return {
    element: elementRef({ key: 'price' }),
    event: 'click',
    name: 'loadProducts',
    url: handlerUrl,
    line: 12,
    column: 7,
    source: 'listener',
    profile: null,
    note: null,
    at: 2000,
    ...overrides,
  };
}

function handlerRequest(column: number, functionName = 'loadProducts'): CapturedRequest {
  return capturedRequest({
    id: 'req1',
    initiator: {
      type: 'script',
      frames: [{ functionName, url: handlerUrl, line: 12, column }],
      async: false,
      mapped: false,
    },
  });
}

function sqlResult(): InspectionSqlResult {
  return {
    columns: ['price'],
    rows: [[1.25]],
    rowCount: 1,
    truncated: false,
    observedAt: 1500,
    driver: 'pg',
  };
}

function trace(overrides: Partial<FlowTrace> = {}): FlowTrace {
  return {
    id: 'trace1',
    status: 'done',
    createdAt: 1000,
    element: {
      tag: 'span',
      text: 'RD$1.25',
      role: null,
      ariaLabel: null,
      inputType: null,
      key: 'price',
      selector: 'span.price',
      kind: 'interactive',
    },
    handler: null,
    requests: [],
    endpoint: null,
    backend: null,
    queries: [],
    execution: null,
    evidence: ['RUNTIME'],
    level: 'N2',
    note: null,
    ...overrides,
  };
}

function traceQuery(
  entry: FlowRuntimeSql,
  id: string,
  status: FlowTraceQuery['status'],
): FlowTraceQuery {
  return {
    id,
    status,
    operation: entry.operation,
    tablesRead: [...entry.tablesRead],
    tablesWritten: [...entry.tablesWritten],
    columns: entry.columns.map((column) => ({ ...column })),
    dialect: entry.dialect,
    parse: entry.parse,
    selectStar: entry.selectStar,
    sql: entry.sql,
    dynamic: false,
    line: entry.line,
    column: entry.column,
    callMethod: 'query',
    callObject: 'db',
    note: 'Consulta de traza.',
    observedAt: entry.observedAt,
    result: entry.result,
  };
}

function queryTrace(query: FlowTraceQuery, file: string): FlowTrace {
  return trace({
    id: `trace-${query.id}`,
    backend: {
      method: 'GET',
      routePath: '/api/products',
      handlerName: 'getProducts',
      file,
      line: 1,
      routeLine: 5,
      endLine: 20,
      framework: 'express',
      resolved: true,
      note: null,
    },
    queries: [query],
  });
}

function priceLink(): RuntimeProvenanceLink {
  return {
    element: elementRef({ key: 'price' }),
    requestId: 'req1',
    method: 'GET',
    path: '/api/products',
    route: { method: 'GET', path: '/api/products', file: 'src/api/products.ts', routeLine: 5 },
    basis: 'identity',
    component: 'Price',
    file: 'src/Price.tsx',
    line: 12,
    code: null,
    dataPath: 'props.price',
    value: '1.00',
    at: 2000,
  };
}

function forwardReachable(snapshot: FlowSnapshot, id: string): Set<string> {
  const outgoing = new Map<string, string[]>();
  for (const edge of snapshot.edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge.to);
    outgoing.set(edge.from, list);
  }
  const seen = new Set<string>([id]);
  const queue = [id];
  while (queue.length > 0) {
    const current = queue.pop();
    if (current === undefined) continue;
    for (const next of outgoing.get(current) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

function handlerSendEdge(
  snapshot: FlowSnapshot,
  handler: RuntimeHandlerLink,
): FlowSnapshot['edges'][number] | undefined {
  const handlerId = `handler:${handler.url}:${handler.line === null ? '' : String(handler.line)}:${
    handler.column === null ? '' : String(handler.column)
  }`;
  return snapshot.edges.find((edge) => edge.id === `SENDS|${handlerId}|request:req1`);
}

function buildPriceMap(
  sql: FlowRuntimeSql[],
  requests: CapturedRequest[],
  options: {
    routes?: StaticRoute[];
    traces?: FlowTrace[];
    runtimeHandlers?: RuntimeHandlerLink[];
  } = {},
): FlowSnapshot {
  return buildFlowSnapshot({
    traces: options.traces ?? [],
    requests,
    routes: options.routes ?? [productsRoute],
    databases: [],
    revision: 1,
    frontend: 'React',
    workspaceOpen: true,
    inventory: [],
    interactions: [],
    references: [],
    occurrences: [],
    runtimeLinks: [priceLink()],
    runtimeHandlers: options.runtimeHandlers ?? [],
    runtimeSql: sql,
  });
}

describe('buildFlowSnapshot procedencia SQL de un elemento', () => {
  it('alcanza la consulta y la tabla aunque el SQL se ejecute en un servicio fuera del manejador', () => {
    const snapshot = buildPriceMap([capturedSql({})], [capturedRequest({ id: 'req1' })]);
    const scope = forwardReachable(snapshot, 'element:price');
    const query = snapshot.nodes.find((node) => node.type === 'query');
    const table = snapshot.nodes.find(
      (node) => node.type === 'table' && node.id === 'table:products',
    );
    expect(query).toBeDefined();
    expect(table).toBeDefined();
    expect(scope.has(query?.id ?? '')).toBe(true);
    expect(scope.has('table:products')).toBe(true);

    const edge = snapshot.edges.find((item) => item.type === 'QUERIES' && item.to === query?.id);
    expect(edge?.from).toBe('function:src/api/products.ts:5:20');
    expect(edge?.correlation).toBe('heuristic');
    expect(edge?.note).toContain('ventana de 3 s');
  });

  it('no inventa asociación cuando ninguna petición cubre la ventana de la consulta', () => {
    const snapshot = buildPriceMap(
      [capturedSql({ observedAt: 9000 })],
      [capturedRequest({ id: 'req1' })],
    );
    const query = snapshot.nodes.find((node) => node.type === 'query');
    expect(query).toBeDefined();
    expect(query?.note).toContain('Sin función asociada');
    expect(snapshot.edges.some((edge) => edge.type === 'QUERIES' && edge.to === query?.id)).toBe(
      false,
    );
    const scope = forwardReachable(snapshot, 'element:price');
    expect(scope.has(query?.id ?? '')).toBe(false);
  });

  it('prefiere la función por sitio de llamada cuando el SQL cae dentro del manejador', () => {
    const snapshot = buildPriceMap(
      [capturedSql({ file: 'src/api/products.ts', line: 10 })],
      [capturedRequest({ id: 'req1' })],
    );
    const query = snapshot.nodes.find((node) => node.type === 'query');
    const edge = snapshot.edges.find((item) => item.type === 'QUERIES' && item.to === query?.id);
    expect(edge?.from).toBe('function:src/api/products.ts:5:20');
    expect(edge?.note).toContain('archivo y línea de la pila');
  });
});

describe('buildFlowSnapshot correlación exacta del iniciador', () => {
  it('mantiene heuristic la misma línea con distinta columna aunque coincida el nombre', () => {
    const handler = runtimeHandler({ column: 8 });
    const snapshot = buildPriceMap([], [handlerRequest(7)], { runtimeHandlers: [handler] });
    const edge = handlerSendEdge(snapshot, handler);

    expect(edge?.correlation).toBe('heuristic');
    expect(edge?.note).toContain('asociación por nombre');
    expect(edge?.note).not.toContain('evidencia directa por ubicación');
  });

  it('marca direct URL, línea y columna exactos y cita la ubicación completa', () => {
    const handler = runtimeHandler();
    const snapshot = buildPriceMap([], [handlerRequest(7, 'fetchProducts')], {
      runtimeHandlers: [handler],
    });
    const edge = handlerSendEdge(snapshot, handler);

    expect(edge?.correlation).toBe('direct');
    expect(edge?.note).toContain(`${handlerUrl}:12:7`);
  });

  it('mantiene heuristic el mismo nombre en un sitio distinto', () => {
    const handler = runtimeHandler({ url: 'http://localhost:5173/src/other-products.ts' });
    const snapshot = buildPriceMap([], [handlerRequest(7)], { runtimeHandlers: [handler] });
    const edge = handlerSendEdge(snapshot, handler);

    expect(edge?.correlation).toBe('heuristic');
    expect(edge?.note).toContain('asociación por nombre');
  });

  it('no promociona a direct una petición de traza solo por el nombre del manejador', () => {
    const handler: FlowTraceHandler = {
      event: 'click',
      name: 'loadProducts',
      url: handlerUrl,
      line: 12,
      column: 7,
      source: 'listener',
      note: null,
      profile: null,
    };
    const request: FlowTrace['requests'][number] = {
      id: 'req1',
      method: 'GET',
      path: '/api/products',
      startedAt: 1000,
      wallStartedAt: 1000,
      statusCode: 200,
      durationMs: 20,
      outcome: 'finished',
      correlation: 'heuristic',
      initiatorFunction: 'loadProducts',
      phase: 'after-click',
      backend: null,
    };
    const snapshot = buildPriceMap([], [], { traces: [trace({ handler, requests: [request] })] });
    const edge = snapshot.edges.find(
      (item) => item.id === `SENDS|handler:${handlerUrl}:12:7|request:req1`,
    );

    expect(edge?.correlation).toBe('heuristic');
    expect(edge?.note).toContain('asociación por nombre');
  });
});

describe('buildFlowSnapshot hidratación SQL', () => {
  it('hidrata la consulta estática sin cambiar su ID ni su forma SQL', () => {
    const result = sqlResult();
    const snapshot = buildPriceMap([capturedSql({ result, count: 3 })], [], {
      routes: [staticSqlRoute],
    });
    const queries = snapshot.nodes.filter((node) => node.type === 'query');

    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({
      id: 'query:sql-products',
      operation: 'select',
      dialect: 'mysql',
      parse: 'ast',
      sql: 'SELECT price FROM products',
      tablesRead: ['products'],
      tablesWritten: [],
      columns: [{ table: 'products', name: 'price', usage: 'select' }],
      selectStar: false,
      result,
      evidence: ['STATIC', 'RUNTIME'],
      occurrences: 3,
    });
    expect(queries[0]?.result).not.toBe(result);
    expect(queries[0]?.result?.rows).not.toBe(result.rows);
    expect(queries[0]?.note).toContain('Sitio SQL estático.');
    expect(queries[0]?.note).toContain('muestra real adjunta');
  });

  it('comparte forma e ID runtime entre una consulta observada y la captura del driver', () => {
    const file = 'src/services/products.ts';
    const result = sqlResult();
    const entry = capturedSql({
      file,
      result,
      dialect: 'mysql',
      columns: [{ table: 'products', name: 'price', usage: 'select' }],
    });
    const possible = traceQuery(entry, 'trace-possible', 'possible');
    const observed = traceQuery(entry, 'trace-observed', 'observed');
    const traceSnapshot = buildPriceMap([], [], {
      traces: [queryTrace(possible, file), queryTrace(observed, file)],
    });
    const capturedSnapshot = buildPriceMap([entry], []);
    const possibleNode = traceSnapshot.nodes.find((node) => node.id === 'query:trace-possible');
    const observedNode = traceSnapshot.nodes.find((node) => node.id.startsWith('query:runtime:'));
    const capturedNode = capturedSnapshot.nodes.find((node) => node.type === 'query');
    const expectedShape = {
      operation: entry.operation,
      dialect: entry.dialect,
      parse: entry.parse,
      sql: entry.sql,
      tablesRead: entry.tablesRead,
      tablesWritten: entry.tablesWritten,
      columns: entry.columns,
      selectStar: entry.selectStar,
      result,
    };

    expect(possibleNode?.evidence).toEqual(['STATIC']);
    expect(observedNode?.evidence).toEqual(['RUNTIME']);
    expect(capturedNode?.evidence).toEqual(['RUNTIME']);
    expect(observedNode?.id).toBe(capturedNode?.id);
    expect(observedNode?.id).toMatch(/^query:runtime:src\/services\/products\.ts:42:[0-9a-f]{8}$/);
    for (const node of [possibleNode, observedNode, capturedNode]) {
      expect(node).toMatchObject(expectedShape);
      expect(node?.result).not.toBe(result);
      expect(node?.result?.rows).not.toBe(result.rows);
      expect(node?.columns).not.toBe(entry.columns);
    }
  });
});
