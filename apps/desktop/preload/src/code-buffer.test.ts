import { afterEach, describe, expect, it, vi } from 'vitest';
import { syncCodeEditorView, type CodeEditorView } from './code-editor';
import {
  codeNeedsLoad,
  createCodeBuffer,
  discardCodeBuffer,
  dirtyCodePaths,
  editCodeBuffer,
  failCodeBufferLoad,
  failCodeBufferSave,
  loadCodeBufferValue,
  saveCodeBufferValue,
} from './code-buffer';

describe('code buffer', () => {
  it('solo reintenta una carga fallida sin ediciones ni conflicto', () => {
    expect(codeNeedsLoad(undefined)).toBe(true);
    const buffer = createCodeBuffer('src/app.ts');
    expect(codeNeedsLoad(buffer)).toBe(false);
    loadCodeBufferValue(buffer, 'uno', 10);
    expect(codeNeedsLoad(buffer)).toBe(false);
    editCodeBuffer(buffer, 'dos');
    failCodeBufferSave(buffer, 'permiso denegado', false);
    expect(codeNeedsLoad(buffer)).toBe(false);
    failCodeBufferSave(buffer, 'cambio externo', true);
    expect(codeNeedsLoad(buffer)).toBe(false);
    discardCodeBuffer(buffer);
    failCodeBufferLoad(buffer, 'no encontrado');
    expect(codeNeedsLoad(buffer)).toBe(true);
  });

  it('marca cambios comparando con la base y conserva el texto al guardar', () => {
    const buffer = createCodeBuffer('src/app.ts');
    loadCodeBufferValue(buffer, 'uno', 10);
    expect(editCodeBuffer(buffer, 'dos')).toBe(true);
    saveCodeBufferValue(buffer, 'dos', 20);
    expect(buffer).toMatchObject({
      baseText: 'dos',
      baseMtimeMs: 20,
      text: 'dos',
      dirty: false,
      error: null,
      conflict: false,
    });
    editCodeBuffer(buffer, 'tres');
    saveCodeBufferValue(buffer, 'dos', 20);
    expect(buffer.text).toBe('tres');
    expect(buffer.dirty).toBe(true);
  });

  it('distingue conflicto de otros errores y permite descartar', () => {
    const buffer = createCodeBuffer('src/app.ts');
    loadCodeBufferValue(buffer, 'uno', 10);
    editCodeBuffer(buffer, 'dos');
    failCodeBufferSave(buffer, 'permiso denegado', false);
    expect(buffer.error).toBe('permiso denegado');
    expect(buffer.conflict).toBe(false);
    failCodeBufferSave(buffer, 'cambio externo', true);
    expect(buffer.error).toBe('El archivo cambió en disco. Recarga o guarda encima.');
    expect(buffer.conflict).toBe(true);
    discardCodeBuffer(buffer);
    expect(buffer).toMatchObject({ text: 'uno', dirty: false, conflict: false, error: null });
  });

  it('lista solo rutas sucias en orden de inserción', () => {
    const clean = createCodeBuffer('a.ts');
    const dirty = createCodeBuffer('b.ts');
    loadCodeBufferValue(clean, 'a', 1);
    loadCodeBufferValue(dirty, 'b', 1);
    editCodeBuffer(dirty, 'c');
    expect(dirtyCodePaths([clean, dirty])).toEqual(['b.ts']);
  });
});

describe('sincronización del editor', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('carga el valor completo aunque el editor limpio tenga el foco', () => {
    const editor = { value: '', readOnly: true } as HTMLTextAreaElement;
    const view = {
      editor,
      save: {},
      reload: {},
      overwrite: {},
      dirty: {},
      status: {},
    } as unknown as CodeEditorView;
    vi.stubGlobal('document', { activeElement: editor });

    syncCodeEditorView(
      view,
      { loading: false, dirty: false, conflict: false, error: null },
      'archivo completo',
      true,
    );

    expect(editor.value).toBe('archivo completo');
    expect(editor.readOnly).toBe(false);
  });

  it('conserva una edición local sucia aunque el editor tenga el foco', () => {
    const editor = { value: 'edición local', readOnly: false } as HTMLTextAreaElement;
    const view = {
      editor,
      save: {},
      reload: {},
      overwrite: {},
      dirty: {},
      status: {},
    } as unknown as CodeEditorView;
    vi.stubGlobal('document', { activeElement: editor });

    syncCodeEditorView(
      view,
      { loading: false, dirty: true, conflict: false, error: null },
      'archivo completo',
      true,
    );

    expect(editor.value).toBe('edición local');
  });
});
