export interface CodeBuffer {
  path: string;
  text: string;
  baseText: string;
  baseMtimeMs: number;
  dirty: boolean;
  loading: boolean;
  error: string | null;
  conflict: boolean;
}

export interface CodeEditorState {
  loading: boolean;
  dirty: boolean;
  conflict: boolean;
  error: string | null;
}

export function createCodeBuffer(path: string): CodeBuffer {
  return {
    path,
    text: '',
    baseText: '',
    baseMtimeMs: 0,
    dirty: false,
    loading: true,
    error: null,
    conflict: false,
  };
}

export function codeNeedsLoad(buffer: CodeBuffer | undefined): boolean {
  return (
    buffer === undefined ||
    (!buffer.loading && !buffer.dirty && !buffer.conflict && buffer.error !== null)
  );
}

export function dirtyCodePaths(buffers: Iterable<CodeBuffer>): string[] {
  return [...buffers].filter((buffer) => buffer.dirty).map((buffer) => buffer.path);
}

export function editCodeBuffer(buffer: CodeBuffer, value: string): boolean {
  const wasDirty = buffer.dirty;
  buffer.text = value;
  buffer.dirty = value !== buffer.baseText;
  return wasDirty !== buffer.dirty;
}

export function loadCodeBufferValue(buffer: CodeBuffer, content: string, mtimeMs: number): void {
  buffer.text = content;
  buffer.baseText = content;
  buffer.baseMtimeMs = mtimeMs;
  buffer.dirty = false;
  buffer.loading = false;
  buffer.error = null;
  buffer.conflict = false;
}

export function saveCodeBufferValue(buffer: CodeBuffer, content: string, mtimeMs: number): void {
  buffer.baseText = content;
  buffer.baseMtimeMs = mtimeMs;
  buffer.dirty = buffer.text !== content;
  buffer.conflict = false;
  buffer.error = null;
}

export function failCodeBufferSave(buffer: CodeBuffer, message: string, conflict: boolean): void {
  buffer.conflict = conflict;
  buffer.error = conflict ? 'El archivo cambió en disco. Recarga o guarda encima.' : message;
}

export function failCodeBufferLoad(buffer: CodeBuffer, message: string): void {
  buffer.loading = false;
  buffer.error = message;
}

export function discardCodeBuffer(buffer: CodeBuffer): void {
  buffer.text = buffer.baseText;
  buffer.dirty = false;
  buffer.conflict = false;
  buffer.error = null;
}
