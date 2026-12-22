import type { CodeEditorState } from './code-buffer';

export interface CodeEditorView {
  wrap: HTMLElement;
  editor: HTMLTextAreaElement;
  save: HTMLButtonElement;
  reload: HTMLButtonElement;
  overwrite: HTMLButtonElement;
  dirty: HTMLElement;
  status: HTMLElement;
}

export interface CodeEditorClasses {
  wrap: string;
  editor: string;
  button: string;
  saveButton?: string;
  reloadButton?: string;
  overwriteButton?: string;
  dirty: string;
  status: string;
  bar: string;
}

export interface CodeEditorOptions {
  path: string;
  value: string;
  classes: CodeEditorClasses;
  pathOnWrap?: boolean;
  stopButtonPropagation?: boolean;
  onInput: (value: string) => void;
  onSave: () => void;
  onReload: () => void;
  onOverwrite: () => void;
  onMount?: (editor: HTMLTextAreaElement) => void;
}

function codeButton(
  label: string,
  className: string,
  onClick: () => void,
  stopPropagation: boolean,
): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = label;
  button.addEventListener('click', (event) => {
    if (stopPropagation) event.stopPropagation();
    onClick();
  });
  return button;
}

export function createCodeEditor(options: CodeEditorOptions): CodeEditorView {
  const { classes, path } = options;
  const wrap = document.createElement('div');
  wrap.className = classes.wrap;
  if (options.pathOnWrap === true) wrap.dataset.codePath = path;
  const editor = document.createElement('textarea');
  editor.className = classes.editor;
  editor.spellcheck = false;
  editor.wrap = 'off';
  editor.value = options.value;
  editor.dataset.codePath = path;
  editor.setAttribute('aria-keyshortcuts', 'Control+S');
  editor.setAttribute('aria-label', `Código de ${path}`);
  const dirty = document.createElement('span');
  dirty.className = classes.dirty;
  dirty.textContent = 'Sin guardar';
  const status = document.createElement('span');
  status.className = classes.status;
  status.setAttribute('role', 'status');
  const stopPropagation = options.stopButtonPropagation === true;
  const buttonClass = (extra: string | undefined): string =>
    extra === undefined ? classes.button : `${classes.button} ${extra}`;
  const view: CodeEditorView = {
    wrap,
    editor,
    save: codeButton(
      'Guardar · Ctrl+S',
      buttonClass(classes.saveButton),
      options.onSave,
      stopPropagation,
    ),
    reload: codeButton(
      'Recargar',
      buttonClass(classes.reloadButton),
      options.onReload,
      stopPropagation,
    ),
    overwrite: codeButton(
      'Guardar encima',
      buttonClass(classes.overwriteButton),
      options.onOverwrite,
      stopPropagation,
    ),
    dirty,
    status,
  };
  editor.addEventListener('click', (event) => {
    event.stopPropagation();
  });
  wrap.addEventListener('input', () => {
    options.onInput(view.editor.value);
  });
  const bar = document.createElement('div');
  bar.className = classes.bar;
  bar.append(view.save, view.reload, view.overwrite, dirty, status);
  wrap.append(editor, bar);
  options.onMount?.(editor);
  return view;
}

export function syncCodeEditorView(
  view: CodeEditorView,
  state: CodeEditorState,
  value: string,
  preserveFocusedValue = false,
): void {
  const ready = !state.loading;
  const preserve =
    ready && preserveFocusedValue && state.dirty && document.activeElement === view.editor;
  view.editor.readOnly = !ready;
  view.editor.placeholder = ready ? '' : 'Cargando el archivo completo…';
  if (ready && !preserve && view.editor.value !== value) {
    view.editor.value = value;
  }
  view.save.hidden = state.conflict;
  view.save.disabled = !ready || !state.dirty;
  view.reload.hidden = !state.conflict;
  view.reload.disabled = !ready || state.dirty;
  view.overwrite.hidden = !state.conflict;
  view.dirty.hidden = !state.dirty;
  view.status.hidden = state.error === null;
  view.status.textContent = state.error ?? '';
}
