import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAP_TOOL_STATE,
  buildMapNodeCard,
  type FlowNode,
  type FlowRequestDetail,
} from './index';

const node: FlowNode = {
  id: 'request:r1',
  type: 'request',
  title: 'GET /api/items',
  subtitle: null,
  file: null,
  line: null,
  endLine: null,
  method: 'GET',
  path: '/api/items',
  url: 'http://127.0.0.1:8080/api/items',
  requestIds: ['r1'],
  traceIds: [],
  evidence: ['RUNTIME'],
  occurrences: 1,
  firstSeen: 0,
  lastSeen: 0,
  note: null,
};

const request: FlowRequestDetail = {
  id: 'r1',
  method: 'GET',
  url: 'http://127.0.0.1:8080/api/items',
  host: '127.0.0.1:8080',
  path: '/api/items',
  resourceType: 'Fetch',
  origin: 'backend',
  outcome: 'finished',
  statusCode: 200,
  mimeType: 'application/json',
  startedAt: 0,
  wallStartedAt: 0,
  durationMs: 1,
  error: null,
  initiator: {
    type: 'script',
    frames: [
      { functionName: 'cargar', url: 'http://127.0.0.1:5173/app.js', line: 41, column: 2 },
      { functionName: null, url: 'http://127.0.0.1:5173/app.js', line: 1, column: 1 },
    ],
    async: false,
    mapped: false,
  },
  headers: {},
  responseHeaders: {},
  requestBody: null,
  responseBody: null,
};

describe('buildMapNodeCard', () => {
  it('muestra las líneas del iniciador ya normalizadas a base 1', () => {
    const card = buildMapNodeCard(node, {
      map: { open: true, building: false, error: null, snapshot: null },
      json: { capture: null, movements: [] },
      requests: { requests: [request] },
      tools: DEFAULT_MAP_TOOL_STATE,
    });
    const section = card.sections.find((candidate) => candidate.id === 'req:r1');
    expect(section?.text).toContain('INICIADOR: cargar http://127.0.0.1:5173/app.js:41');
    expect(section?.text).toContain('(anónimo) http://127.0.0.1:5173/app.js:1');
  });
});
