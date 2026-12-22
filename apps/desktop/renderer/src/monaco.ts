import { WORKBENCH_COLORS, type UiTheme } from '@bdt/protocol';
import * as monaco from 'monaco-editor';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import CssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import HtmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import JsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import TsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

interface MonacoWorkerEnvironment {
  getWorker(workerId: string, label: string): Worker;
}

const globalScope = self as unknown as { MonacoEnvironment?: MonacoWorkerEnvironment };
globalScope.MonacoEnvironment = {
  getWorker(_workerId: string, label: string): Worker {
    if (label === 'typescript' || label === 'javascript') {
      return new TsWorker();
    }
    if (label === 'json') {
      return new JsonWorker();
    }
    if (label === 'css' || label === 'scss' || label === 'less') {
      return new CssWorker();
    }
    if (label === 'html' || label === 'handlebars' || label === 'razor') {
      return new HtmlWorker();
    }
    return new EditorWorker();
  },
};

for (const theme of ['light', 'dark'] as const) {
  const colors = WORKBENCH_COLORS[theme];
  monaco.editor.defineTheme(`bdt-${theme}`, {
    base: theme === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: colors['ink-3'].slice(1) },
      { token: 'string', foreground: colors.green.slice(1) },
      { token: 'keyword', foreground: colors.violet.slice(1) },
      { token: 'number', foreground: colors.amber.slice(1) },
    ],
    colors: {
      'editor.background': colors.bg,
      'editor.foreground': colors.ink,
      'editorLineNumber.foreground': colors['ink-3'],
      'editorLineNumber.activeForeground': colors.ink,
      'editor.selectionBackground': colors['blue-field'],
      'editor.inactiveSelectionBackground': colors['surface-3'],
      'editorCursor.foreground': colors.blue,
      'editor.lineHighlightBackground': colors['surface-2'],
      'editorWidget.background': colors.surface,
      'editorWidget.border': colors.grid,
      'editorSuggestWidget.selectedBackground': colors['blue-field'],
      'scrollbarSlider.background': colors['surface-3'],
      'scrollbarSlider.hoverBackground': colors['surface-4'],
      'editorOverviewRuler.border': colors.bg,
    },
  });
}

export function setMonacoTheme(theme: UiTheme): void {
  monaco.editor.setTheme(theme === 'light' ? 'bdt-light' : 'bdt-dark');
}

const EXTENSION_LANGUAGES: Record<string, string> = {
  ts: 'typescript',
  tsx: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  json: 'json',
  css: 'css',
  scss: 'css',
  less: 'css',
  html: 'html',
  htm: 'html',
  md: 'markdown',
  markdown: 'markdown',
  py: 'python',
  sql: 'sql',
  yml: 'yaml',
  yaml: 'yaml',
  sh: 'shell',
  bash: 'shell',
  go: 'go',
  java: 'java',
  xml: 'xml',
};

export function languageForPath(filePath: string): string {
  const fileName = filePath.split('/').pop() ?? filePath;
  const dotIndex = fileName.lastIndexOf('.');
  if (dotIndex === -1 || dotIndex === fileName.length - 1) {
    return 'plaintext';
  }
  return EXTENSION_LANGUAGES[fileName.slice(dotIndex + 1).toLowerCase()] ?? 'plaintext';
}

export { monaco };
