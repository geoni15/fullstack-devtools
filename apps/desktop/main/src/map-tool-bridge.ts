import type { WebContents } from 'electron';
import {
  BROWSER_PANEL_CHANNELS,
  BdtError,
  DEFAULT_MAP_TOOL_STATE,
  ERROR_CODES,
  MAP_TOOL_CHANNELS,
  MAP_TOOL_COMMAND_SCHEMA,
  ipcFailure,
  type CodeLocation,
  type FlowJsonState,
  type FlowMapState,
  type FlowRequestState,
  type IpcResult,
  type MapCodeBuffer,
  type MapToolCommand,
  type MapToolState,
} from '@bdt/protocol';
import type { WorkspaceService } from './workspace';

interface MapToolSender {
  sender: WebContents;
  senderFrame: WebContents['mainFrame'] | null;
}

export interface MapToolBridgeOptions {
  workspace: WorkspaceService;
  isTrusted(event: MapToolSender): boolean;
  getConsumers(): WebContents[];
  getMapContents(): WebContents | null;
  revealCode(location: CodeLocation): CodeLocation | null;
  highlightNode(nodeId: string): void;
  onCodeDirty(paths: string[]): void;
}

interface ConsumerBodies {
  json: Set<string>;
  requests: Set<string>;
}

function emptyJson(): FlowJsonState {
  return { capture: null, movements: [] };
}

function emptyMap(): FlowMapState {
  return { open: false, building: false, error: null, snapshot: null };
}

function emptyRequests(): FlowRequestState {
  return { requests: [] };
}

function failure(error: unknown): IpcResult<never> {
  return ipcFailure(error);
}

function safeErrorMessage(error: unknown, fallback: string): string {
  return error instanceof BdtError ? error.message : fallback;
}

export class MapToolBridge {
  private map: FlowMapState = emptyMap();
  private json: FlowJsonState = emptyJson();
  private requests: FlowRequestState = emptyRequests();
  private tools: MapToolState = structuredClone(DEFAULT_MAP_TOOL_STATE);
  private readonly ready = new Set<WebContents>();
  private readonly bodies = new Map<WebContents, ConsumerBodies>();
  private codeQueues = new Map<string, Promise<void>>();

  constructor(private readonly options: MapToolBridgeOptions) {}

  isTrusted(event: MapToolSender): boolean {
    return (
      event.senderFrame !== null &&
      event.senderFrame === event.sender.mainFrame &&
      this.options.isTrusted(event)
    );
  }

  register(sender: WebContents): IpcResult<void> {
    if (sender.isDestroyed()) return failure(ERROR_CODES.INTERNAL);
    if (!this.ready.has(sender)) {
      this.ready.add(sender);
      sender.once('destroyed', () => {
        this.ready.delete(sender);
        this.bodies.delete(sender);
      });
    }
    // Una recarga conserva WebContents, pero descarta las cachés del preload.
    this.bodies.set(sender, { json: new Set(), requests: new Set() });
    this.sendToolState(sender);
    this.sendMapData(sender);
    this.sendJsonData(sender);
    this.sendRequestData(sender);
    return { ok: true, value: undefined };
  }

  getState(): MapToolState {
    return structuredClone(this.tools);
  }

  getObservationState() {
    return { map: this.map, json: this.json, selectedNodeId: this.tools.selectedNodeId };
  }

  focusObservedNode(id: string): boolean {
    if (this.node(id) === null) return false;
    this.select(id, true);
    this.broadcastToolState();
    return true;
  }

  updateMap(state: FlowMapState): void {
    this.map = structuredClone(state);
    if (
      this.tools.selectedNodeId !== null &&
      this.map.snapshot?.nodes.some((node) => node.id === this.tools.selectedNodeId) !== true
    ) {
      this.tools.selectedNodeId = null;
      this.tools.focusNodeId = null;
      this.tools.selectedCell = null;
      this.broadcastToolState();
    }
    for (const consumer of this.ready) this.sendMapData(consumer);
  }

  updateJson(state: FlowJsonState): void {
    this.json = structuredClone(state);
    for (const consumer of this.ready) this.sendJsonData(consumer);
  }

  updateRequests(state: FlowRequestState): void {
    this.requests = structuredClone(state);
    for (const consumer of this.ready) this.sendRequestData(consumer);
  }

  reset(): void {
    this.map = emptyMap();
    this.json = emptyJson();
    this.requests = emptyRequests();
    this.tools = structuredClone(DEFAULT_MAP_TOOL_STATE);
    this.codeQueues.clear();
    this.baseTexts.clear();
    for (const consumer of this.ready)
      this.bodies.set(consumer, { json: new Set(), requests: new Set() });
    this.broadcastToolState();
    for (const consumer of this.ready) {
      this.sendMapData(consumer);
      this.sendJsonData(consumer);
      this.sendRequestData(consumer);
    }
    this.options.onCodeDirty([]);
  }

  async saveAllCode(): Promise<void> {
    try {
      await this.apply({ type: 'save-all-code' });
      this.broadcastToolState();
      this.options.onCodeDirty(this.dirtyPaths());
    } catch (error) {
      this.broadcastToolState();
      this.options.onCodeDirty(this.dirtyPaths());
      throw error;
    }
  }

  async discardAllCode(): Promise<void> {
    await this.apply({ type: 'discard-all-code' });
    this.broadcastToolState();
    this.options.onCodeDirty(this.dirtyPaths());
  }

  async command(sender: WebContents, raw: unknown): Promise<IpcResult<void>> {
    const parsed = MAP_TOOL_COMMAND_SCHEMA.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: { code: ERROR_CODES.IPC_INVALID_PAYLOAD, message: 'Comando de mapa no válido.' },
      };
    }
    if (!this.ready.has(sender)) {
      return {
        ok: false,
        error: { code: ERROR_CODES.IPC_UNAUTHORIZED, message: 'La herramienta aún no está lista.' },
      };
    }
    const command = parsed.data;
    try {
      await this.apply(command);
      this.broadcastToolState();
      this.options.onCodeDirty(this.dirtyPaths());
      return { ok: true, value: undefined };
    } catch (error) {
      this.broadcastToolState();
      this.options.onCodeDirty(this.dirtyPaths());
      return failure(error);
    }
  }

  private async apply(command: MapToolCommand): Promise<void> {
    switch (command.type) {
      case 'select-node':
        this.select(command.nodeId, false);
        return;
      case 'focus-node':
        this.select(command.nodeId, true);
        return;
      case 'clear-selection':
        this.tools.selectedNodeId = null;
        this.tools.focusNodeId = null;
        this.tools.selectedCell = null;
        return;
      case 'toggle-node': {
        const values = this.tools.expandedNodes;
        const index = values.indexOf(command.nodeId);
        if (index < 0) values.push(command.nodeId);
        else values.splice(index, 1);
        return;
      }
      case 'toggle-section':
        this.toggle(command.key);
        return;
      case 'set-trace-shown':
        this.tools.traceShown = Math.min(command.count, this.traceCount());
        return;
      case 'select-cell': {
        const node = this.node(command.tableId);
        if (node?.type !== 'table' || node.result === null || node.result === undefined) return;
        const index = node.result.columns.findIndex(
          (column) => column.toLowerCase() === command.column.toLowerCase(),
        );
        if (
          index < 0 ||
          (command.rowIndex !== null && node.result.rows[command.rowIndex] === undefined)
        )
          return;
        this.tools.selectedNodeId = node.id;
        this.tools.focusNodeId = null;
        this.tools.selectedCell = {
          tableId: node.id,
          column: node.result.columns[index] ?? command.column,
          rowIndex: command.rowIndex,
        };
        return;
      }
      case 'load-code':
        await this.loadCode(command.path, command.revealLine);
        return;
      case 'input-code': {
        const buffer = this.tools.codeBuffers[command.path];
        if (buffer === undefined || buffer.loading) return;
        buffer.text = command.value;
        buffer.dirty = command.value !== this.baseText(command.path);
        return;
      }
      case 'save-code':
        await this.saveCode(command.path, false);
        return;
      case 'reload-code': {
        const buffer = this.tools.codeBuffers[command.path];
        if (buffer?.dirty === true) {
          throw new BdtError(
            ERROR_CODES.FILE_CONFLICT,
            'Hay cambios sin guardar. Guárdalos o descártalos antes de recargar.',
          );
        }
        delete this.tools.codeBuffers[command.path];
        await this.loadCode(command.path, null);
        return;
      }
      case 'overwrite-code':
        await this.saveCode(command.path, true);
        return;
      case 'save-all-code':
        for (const path of this.dirtyPaths()) await this.saveCode(path, false);
        if (
          Object.values(this.tools.codeBuffers).some(
            (buffer) => buffer.dirty || buffer.conflict || buffer.error !== null,
          )
        ) {
          throw new BdtError(
            ERROR_CODES.FILE_CONFLICT,
            'No se pudieron guardar todos los archivos. Revisa los conflictos pendientes.',
          );
        }
        return;
      case 'discard-all-code':
        await Promise.allSettled([...this.codeQueues.values()]);
        this.tools.codeBuffers = {};
        this.baseTexts.clear();
        this.codeQueues.clear();
        return;
      case 'reveal-location':
        this.options.revealCode(command.location);
        return;
      case 'highlight-node':
        this.options.highlightNode(command.nodeId);
        return;
    }
  }

  private node(id: string) {
    return this.map.snapshot?.nodes.find((node) => node.id === id) ?? null;
  }

  private select(id: string, focus: boolean): void {
    if (this.node(id) === null) return;
    this.tools.selectedNodeId = id;
    this.tools.focusNodeId = focus ? id : null;
    this.tools.selectedCell = null;
  }

  private toggle(key: string): void {
    const values = key.startsWith('node:') ? this.tools.expandedNodes : this.tools.expandedSections;
    const index = values.indexOf(key);
    if (index < 0) values.push(key);
    else values.splice(index, 1);
  }

  private traceCount(): number {
    return (this.map.snapshot?.nodes ?? []).filter(
      (node) =>
        (node.type === 'element' || node.type === 'structure' || node.type === 'asset') &&
        ((node.events?.length ?? 0) > 0 || node.traceIds.length > 0),
    ).length;
  }

  private dirtyPaths(): string[] {
    return Object.values(this.tools.codeBuffers)
      .filter((buffer) => buffer.dirty)
      .map((buffer) => buffer.path);
  }

  private baseText(path: string): string {
    // El propietario conserva el texto base aunque el payload proyectado no lo expone.
    return this.baseTexts.get(path) ?? '';
  }

  private readonly baseTexts = new Map<string, string>();

  private async loadCode(path: string, revealLine: number | null): Promise<void> {
    const previous = this.codeQueues.get(path) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        const current = this.tools.codeBuffers[path];
        if (
          current !== undefined &&
          (current.loading || current.dirty || current.conflict || current.error === null)
        )
          return;
        const buffer: MapCodeBuffer = current ?? {
          path,
          text: '',
          baseMtimeMs: 0,
          dirty: false,
          loading: true,
          error: null,
          conflict: false,
        };
        buffer.loading = true;
        buffer.error = null;
        this.tools.codeBuffers[path] = buffer;
        this.broadcastToolState();
        try {
          const file = this.options.workspace.readFile(path);
          buffer.text = file.content;
          buffer.baseMtimeMs = file.mtimeMs;
          buffer.dirty = false;
          buffer.conflict = false;
          this.baseTexts.set(path, file.content);
        } catch (error) {
          buffer.error = safeErrorMessage(error, 'No se pudo leer el archivo.');
        } finally {
          buffer.loading = false;
        }
        if (revealLine !== null) this.options.revealCode({ path, line: revealLine, endLine: null });
        this.broadcastToolState();
      });
    this.codeQueues.set(path, next);
    await next;
  }

  private async saveCode(path: string, overwrite: boolean): Promise<void> {
    const previous = this.codeQueues.get(path) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        const buffer = this.tools.codeBuffers[path];
        if (buffer === undefined || buffer.loading) return;
        if (buffer.conflict && !overwrite) {
          throw new BdtError(
            ERROR_CODES.FILE_CONFLICT,
            'El archivo cambió en disco. Recarga o guarda encima.',
          );
        }
        if (!buffer.dirty && !overwrite) return;
        const content = buffer.text;
        try {
          if (overwrite) {
            const disk = this.options.workspace.readFile(path);
            buffer.baseMtimeMs = disk.mtimeMs;
          }
          const saved = await this.options.workspace.saveFile({
            path,
            content,
            baseMtimeMs: buffer.baseMtimeMs,
          });
          buffer.baseMtimeMs = saved.mtimeMs;
          buffer.dirty = buffer.text !== content;
          buffer.conflict = false;
          buffer.error = null;
          this.baseTexts.set(path, content);
        } catch (error) {
          const conflict =
            error instanceof Error && 'code' in error && error.code === ERROR_CODES.FILE_CONFLICT;
          buffer.conflict = conflict;
          buffer.error = conflict
            ? 'El archivo cambió en disco. Recarga o guarda encima.'
            : safeErrorMessage(error, 'No se pudo guardar el archivo.');
          if (conflict) {
            throw new BdtError(
              ERROR_CODES.FILE_CONFLICT,
              'El archivo cambió en disco. Recarga o guarda encima.',
            );
          }
          throw error;
        }
      });
    this.codeQueues.set(path, next);
    await next;
  }

  private sendToolState(consumer: WebContents): void {
    if (!consumer.isDestroyed())
      consumer.send(MAP_TOOL_CHANNELS.state, structuredClone(this.tools));
  }

  private broadcastToolState(): void {
    for (const consumer of this.ready) this.sendToolState(consumer);
  }

  private sendMapData(consumer: WebContents): void {
    if (!consumer.isDestroyed())
      consumer.send(BROWSER_PANEL_CHANNELS.mapData, this.map);
  }

  private sendJsonData(consumer: WebContents): void {
    if (consumer.isDestroyed()) return;
    const sent = this.bodies.get(consumer)?.json ?? new Set<string>();
    const alive = new Set<string>();
    const movements = this.json.movements.map((movement) => {
      if (movement.body !== null) alive.add(movement.id);
      if (movement.body === null) return movement;
      if (sent.has(movement.id)) return { ...movement, body: null, bodyOmitted: true };
      sent.add(movement.id);
      return movement;
    });
    for (const id of sent) if (!alive.has(id)) sent.delete(id);
    consumer.send(BROWSER_PANEL_CHANNELS.jsonData, { capture: this.json.capture, movements });
  }

  private sendRequestData(consumer: WebContents): void {
    if (consumer.isDestroyed()) return;
    const sent = this.bodies.get(consumer)?.requests ?? new Set<string>();
    if (this.requests.requests.length === 0) sent.clear();
    const requests = this.requests.requests.map((request) => {
      const sendRequest = request.requestBody !== null && !sent.has(`${request.id}:request`);
      const sendResponse = request.responseBody !== null && !sent.has(`${request.id}:response`);
      if (sendRequest) sent.add(`${request.id}:request`);
      if (sendResponse) sent.add(`${request.id}:response`);
      return {
        ...request,
        requestBody: sendRequest ? request.requestBody : null,
        responseBody: sendResponse ? request.responseBody : null,
        requestBodyOmitted: request.requestBody !== null && !sendRequest,
        responseBodyOmitted: request.responseBody !== null && !sendResponse,
      };
    });
    consumer.send(BROWSER_PANEL_CHANNELS.requestData, { requests });
  }

  getConsumers(): WebContents[] {
    const consumers = this.options.getConsumers();
    const map = this.options.getMapContents();
    if (map !== null && !consumers.includes(map)) consumers.push(map);
    return consumers.filter((consumer) => !consumer.isDestroyed());
  }
}
