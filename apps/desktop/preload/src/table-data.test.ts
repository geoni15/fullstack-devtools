import type {
  FlowEdge,
  FlowNode,
  FlowNodeType,
  FlowSnapshot,
  InspectionSqlResult,
} from '@bdt/protocol';
import { describe, expect, it } from 'vitest';
import { buildTableIndex, tableCellAt, tableCellKey } from './table-data';

function node(id: string, type: FlowNodeType, overrides: Partial<FlowNode> = {}): FlowNode {
  return {
    id,
    type,
    title: id,
    subtitle: null,
    file: null,
    line: null,
    endLine: null,
    method: null,
    path: null,
    url: null,
    requestIds: [],
    traceIds: [],
    evidence: ['STATIC'],
    occurrences: 1,
    firstSeen: 0,
    lastSeen: 0,
    note: null,
    ...overrides,
  };
}

function edge(type: FlowEdge['type'], from: string, to: string): FlowEdge {
  return {
    id: `${type}|${from}|${to}`,
    type,
    from,
    to,
    evidence: ['STATIC'],
    correlation: 'direct',
    occurrences: 1,
    lastSeen: 0,
    traceIds: [],
    note: null,
  };
}

function result(
  columns: string[],
  rows: InspectionSqlResult['rows'],
  observedAt: number,
  overrides: Partial<InspectionSqlResult> = {},
): InspectionSqlResult {
  return {
    columns,
    rows,
    rowCount: rows.length,
    truncated: false,
    observedAt,
    driver: 'pg',
    ...overrides,
  };
}

function snapshot(nodes: FlowNode[], edges: FlowEdge[] = []): FlowSnapshot {
  return {
    revision: 1,
    builtAt: 1,
    nodes,
    edges,
    interactions: [],
    stats: {
      clicks: 0,
      files: 0,
      requests: 0,
      externalRequests: 0,
      preflightRequests: 0,
      routes: 0,
      functions: nodes.filter((item) => item.type === 'function').length,
      queries: nodes.filter((item) => item.type === 'query').length,
      tables: nodes.filter((item) => item.type === 'table').length,
      databases: nodes.filter((item) => item.type === 'database').length,
      controls: 0,
      forms: 0,
      interactions: 0,
    },
    stack: { frontend: null, backend: null, database: null, workspaceOpen: true },
  };
}

describe('buildTableIndex', () => {
  it('indexa varias tablas y resuelve columnas cualificadas sin inventar asociaciones', () => {
    const join = node('query:join', 'query', {
      tablesRead: ['users', 'audit'],
      tablesWritten: ['audit'],
      evidence: ['STATIC', 'RUNTIME'],
      columns: [
        { table: 'users', name: 'id', usage: 'select' },
        { table: 'audit', name: 'id', usage: 'where' },
        { table: 'users', name: 'email', usage: 'select' },
        { table: null, name: 'ambigua', usage: 'select' },
        { table: 'ausente', name: 'perdida', usage: 'select' },
      ],
    });
    const insert = node('query:insert', 'query', {
      tablesWritten: ['audit'],
      columns: [{ table: 'audit', name: 'id', usage: 'insert' }],
    });
    const index = buildTableIndex(
      snapshot(
        [
          node('table:users', 'table', { title: 'Users' }),
          node('table:audit', 'table', { title: 'Audit' }),
          node('function:join', 'function'),
          join,
          insert,
          node('database:main', 'database', { title: 'Principal', subtitle: 'PostgreSQL' }),
        ],
        [
          edge('QUERIES', 'function:join', join.id),
          edge('USES', join.id, 'database:main'),
          edge('USES', insert.id, 'database:main'),
        ],
      ),
    );

    expect([...index.byId.keys()]).toEqual(['table:users', 'table:audit']);
    const users = index.of('table:users');
    const audit = index.of('table:audit');
    expect(users?.queries.map((query) => query.node.id)).toEqual([join.id]);
    expect(audit?.queries.map((query) => query.node.id)).toEqual([join.id, insert.id]);
    expect(users?.columns.map((column) => column.key)).toEqual([
      'table:users::id',
      'table:users::email',
    ]);
    expect(audit?.columns.map((column) => column.key)).toEqual(['table:audit::id']);
    expect(users?.queries[0]?.columns).toEqual([
      { tableId: 'table:users', key: 'table:users::id', name: 'id', usage: 'select' },
      { tableId: 'table:audit', key: 'table:audit::id', name: 'id', usage: 'where' },
      {
        tableId: 'table:users',
        key: 'table:users::email',
        name: 'email',
        usage: 'select',
      },
    ]);
    expect(users?.queries[0]).toMatchObject({ read: true, write: true, runtime: true });
    expect(users?.queries[0]?.functionNode?.id).toBe('function:join');
    expect(users).toMatchObject({
      read: true,
      write: false,
      runtime: true,
      databaseId: 'database:main',
      databaseTitle: 'Principal · PostgreSQL',
    });
    expect(audit).toMatchObject({ read: true, write: true, runtime: true });
    expect(audit?.columns[0]).toMatchObject({
      name: 'id',
      usages: new Set(['where', 'insert']),
      queryIds: new Set([join.id, insert.id]),
      runtime: true,
    });
  });

  it('conserva la resolución por nombre y la deduplicación de tablas y columnas repetidas', () => {
    const query = node('query:duplicates', 'query', {
      tablesRead: ['items', 'ITEMS'],
      tablesWritten: ['items'],
      columns: [
        { table: 'items', name: 'Name', usage: 'where' },
        { table: 'ITEMS', name: 'name', usage: 'select' },
        { table: 'items', name: 'Name', usage: 'select' },
      ],
    });
    const index = buildTableIndex(
      snapshot([
        node('table:items', 'table', { title: 'items' }),
        node('table:items-copy', 'table', { title: 'ITEMS' }),
        query,
      ]),
    );
    const table = index.of('table:items-copy');

    expect([...index.byId.keys()]).toEqual(['table:items-copy']);
    expect(table?.queries).toHaveLength(1);
    expect(table?.queries[0]).toMatchObject({ read: true, write: true });
    expect(table?.columns).toHaveLength(1);
    expect(table?.columns[0]).toMatchObject({
      key: 'table:items-copy::name',
      name: 'Name',
      usages: new Set(['where', 'select']),
      queryIds: new Set([query.id]),
    });
    expect(table?.grid.columns[0]?.tags).toEqual(['select', 'where']);
  });

  it('mantiene SELECT *, las columnas desconocidas y las tablas sin columnas', () => {
    const star = node('query:star', 'query', {
      operation: 'select',
      tablesRead: ['users'],
      selectStar: true,
      evidence: ['RUNTIME'],
      result: result(['id', 'extra'], [[1, 'valor']], new Date(1970, 0, 1).getTime()),
    });
    const unknown = node('query:unknown', 'query', {
      tablesRead: ['orders', 'logs'],
      columns: [{ table: null, name: 'id', usage: 'select' }],
    });
    const partial = node('query:partial', 'query', {
      tablesRead: ['accounts', 'profiles'],
      columns: [{ table: 'accounts', name: 'id', usage: 'select' }],
    });
    const empty = node('query:empty', 'query', { tablesRead: ['empty'] });
    const index = buildTableIndex(
      snapshot([
        node('table:users', 'table', { title: 'users' }),
        node('table:orders', 'table', { title: 'orders' }),
        node('table:logs', 'table', { title: 'logs' }),
        node('table:accounts', 'table', { title: 'accounts' }),
        node('table:profiles', 'table', { title: 'profiles' }),
        node('table:empty', 'table', { title: 'empty' }),
        star,
        unknown,
        partial,
        empty,
      ]),
    );

    expect(index.of('table:users')).toMatchObject({
      selectStar: true,
      unknownColumns: false,
      columns: [],
      notes: ['SELECT * · columnas no declaradas', 'Muestra real · 1 fila · pg · 00:00:00'],
    });
    expect(index.of('table:users')?.grid.columns.map((column) => column.name)).toEqual([
      'id',
      'extra',
    ]);
    expect(index.of('table:users')?.grid.rows[0]?.cells.map((cell) => cell.tags)).toEqual([
      ['select'],
      ['select'],
    ]);
    expect(index.of('table:orders')).toMatchObject({
      selectStar: false,
      unknownColumns: true,
      notes: ['columnas no identificadas'],
    });
    expect(index.of('table:logs')).toMatchObject({
      selectStar: false,
      unknownColumns: true,
      notes: ['columnas no identificadas'],
    });
    expect(index.of('table:profiles')).toMatchObject({
      selectStar: false,
      unknownColumns: false,
      notes: ['sin columnas declaradas'],
    });
    expect(index.of('table:empty')).toMatchObject({
      selectStar: false,
      unknownColumns: true,
      notes: ['columnas no identificadas'],
    });
  });

  it('ordena muestras por hora y conserva filas, valores, notas y marcas RUNTIME', () => {
    const lateAt = new Date(2024, 0, 2, 3, 4, 5).getTime();
    const late = node('query:late', 'query', {
      tablesRead: ['events'],
      columns: [{ table: 'events', name: 'id', usage: 'select' }],
      evidence: ['STATIC', 'RUNTIME'],
      result: result(['id', 'missing'], [[3]], lateAt, { driver: 'mysql' }),
    });
    const early = node('query:early', 'query', {
      tablesRead: ['events'],
      columns: [{ table: 'events', name: 'id', usage: 'select' }],
      evidence: ['RUNTIME'],
      result: result(
        ['id', 'value'],
        [
          [1, null],
          [2, ''],
        ],
        1000,
      ),
    });
    const tied = node('query:tied', 'query', {
      tablesRead: ['events'],
      columns: [{ table: 'events', name: 'id', usage: 'where' }],
      result: result(['id', 'value'], [[4, '  texto\n ancho  ']], 1000, { truncated: true }),
    });
    const index = buildTableIndex(
      snapshot([node('table:events', 'table', { title: 'events' }), late, early, tied]),
    );
    const table = index.of('table:events');

    expect(table?.queries.map((query) => query.node.id)).toEqual([late.id, early.id, tied.id]);
    expect(table?.samples.map((sample) => sample.query.node.id)).toEqual([
      early.id,
      tied.id,
      late.id,
    ]);
    expect(table?.grid.rows.map((row) => row.cells[0]?.text)).toEqual(['1', '2', '4', '3']);
    expect(table?.grid.rows[1]?.cells[1]).toMatchObject({ text: "''", kind: 'value' });
    expect(table?.grid.rows[0]?.cells[1]).toMatchObject({ text: 'null', kind: 'null' });
    expect(table?.grid.rows[2]?.cells[1]?.text).toBe(' texto ancho ');
    expect(table?.grid.rows[3]?.cells[1]).toMatchObject({
      text: '·',
      kind: 'absent',
      tags: [],
      heat: null,
    });
    expect(table?.notes).toEqual([
      'Muestra real · 4 filas · 3 ejecuciones · truncada · mysql · 03:04:05',
    ]);
    expect(table).toMatchObject({ runtime: true });
    expect(table?.columns[0]).toMatchObject({ runtime: true });
  });

  it('conserva el orden de tablas, consultas y columnas y los filtros read/write', () => {
    const users = node('table:users', 'table', { title: 'users' });
    const orders = node('table:orders', 'table', { title: 'orders' });
    const readUsers = node('query:read-users', 'query', {
      tablesRead: ['users'],
      columns: [
        { table: 'users', name: 'zeta', usage: 'where' },
        { table: 'users', name: 'beta', usage: 'select' },
        { table: 'users', name: 'alpha', usage: 'select' },
      ],
    });
    const writeUsers = node('query:write-users', 'query', {
      tablesWritten: ['users'],
      columns: [{ table: 'users', name: 'id', usage: 'insert' }],
    });
    const both = node('query:both', 'query', {
      tablesRead: ['orders'],
      tablesWritten: ['orders'],
      operation: 'update',
      columns: [{ table: 'orders', name: 'id', usage: 'set' }],
    });
    const unresolved = node('query:unresolved', 'query', {
      tablesRead: ['fantasmas'],
      tablesWritten: ['fantasmas'],
    });
    const graph = snapshot([users, orders, readUsers, writeUsers, both, unresolved]);
    const all = buildTableIndex(graph);
    const read = buildTableIndex(graph, 'read');
    const write = buildTableIndex(graph, 'write');

    expect([...all.byId.keys()]).toEqual(['table:users', 'table:orders']);
    expect(all.of('table:users')?.queries.map((query) => query.node.id)).toEqual([
      readUsers.id,
      writeUsers.id,
    ]);
    expect(all.of('table:users')?.columns.map((column) => column.name)).toEqual([
      'zeta',
      'beta',
      'alpha',
      'id',
    ]);
    expect(all.of('table:users')?.grid.columns.map((column) => column.name)).toEqual([
      'alpha',
      'beta',
      'id',
      'zeta',
    ]);
    expect([...read.byId.keys()]).toEqual(['table:users', 'table:orders']);
    expect(read.of('table:users')?.queries.map((query) => query.node.id)).toEqual([readUsers.id]);
    expect([...write.byId.keys()]).toEqual(['table:users', 'table:orders']);
    expect(write.of('table:users')?.queries.map((query) => query.node.id)).toEqual([writeUsers.id]);
    expect(all.of('table:orders')?.queries[0]).toMatchObject({ read: true, write: true });
    expect(all.of('missing')).toBeNull();
    expect(all.heightOf('missing')).toBeNull();
    expect(all.widthOf('missing')).toBeNull();
    expect(all.anchorYOf('missing', readUsers.id)).toBe(48);
    expect(all.rowQueryOf('missing', 0)).toBeNull();
  });

  it('conserva claves de celda, búsqueda y geometría del índice', () => {
    const query = node('query:geometry', 'query', {
      sql: 'SELECT ID FROM accounts',
      tablesRead: ['accounts'],
      columns: [{ table: 'accounts', name: 'ID', usage: 'select' }],
      evidence: ['RUNTIME'],
      result: result(['id'], [[7], [8]], 1000),
    });
    const index = buildTableIndex(
      snapshot([node('table:accounts', 'table', { title: 'Accounts' }), query]),
    );
    const table = index.of('table:accounts');

    expect(tableCellKey('table:accounts', 'ID', 2)).toBe('table:accounts::id::2');
    expect(table && tableCellAt(table, 'ID', 1)).toBe('8');
    expect(table && tableCellAt(table, 'ID', 2)).toBeNull();
    expect(table?.search).toBe('accounts id select select id from accounts');
    expect(index.heightOf('table:accounts')).toBe(
      48 + (table?.grid.height ?? 0) + (table?.notes.length ?? 0) * 16,
    );
    expect(index.widthOf('table:accounts')).toBe(Math.max(360, table?.grid.width ?? 0));
    expect(index.rowQueryOf('table:accounts', 1)?.node.id).toBe(query.id);
    expect(index.anchorYOf('table:accounts', query.id)).toBe(
      48 + (table?.grid.headerHeight ?? 0) + (table?.grid.rowHeight ?? 0) * 0.5,
    );
  });
});
