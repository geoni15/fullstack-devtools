import { Icon } from './Icon';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useBrowser } from '../state/browser-store';
import { useWorkspace } from '../state/workspace-store';
import { AppView } from './AppView';

const MonacoPane = lazy(async () => {
  try {
    const editor = await import('./MonacoPane');
    return { default: editor.MonacoPane };
  } catch {
    return {
      default: () => (
        <div className="editor-message" role="alert">
          No se pudo cargar el editor. Vuelve a abrir DevTools para reintentarlo.
        </div>
      ),
    };
  }
});

type EditorView = 'app' | 'file';

function formatBytes(size: number): string {
  if (size < 1024) {
    return `${size} B`;
  }
  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KiB`;
  }
  return `${(size / (1024 * 1024)).toFixed(1)} MiB`;
}

function EmptyEditor() {
  return (
    <div className="editor-empty">
      <p className="empty-title">Sin archivo abierto</p>
      <p className="empty-text">
        Selecciona un archivo en el explorador para editarlo.
      </p>
    </div>
  );
}

export function EditorArea() {
  const { state, activateTab, closeTab, editTab, saveTab, reloadTab } = useWorkspace();
  const browser = useBrowser();
  const [view, setView] = useState<EditorView>('app');
  const [pendingClose, setPendingClose] = useState<string | null>(null);
  const activeTab = state.tabs.find((tab) => tab.path === state.activePath) ?? null;
  const closingTab = state.tabs.find((tab) => tab.path === pendingClose) ?? null;

  useEffect(() => {
    if (state.activePath !== null) {
      setView('file');
    }
  }, [state.activePath]);

  useEffect(() => {
    if (state.reveal !== null) {
      setView('file');
    }
  }, [state.reveal]);

  const openFileTab = (path: string): void => {
    activateTab(path);
    setView('file');
  };

  const requestClose = (path: string, dirty: boolean): void => {
    if (dirty) {
      setPendingClose(path);
      return;
    }
    closeTab(path);
  };

  const saveAndClose = async (path: string): Promise<void> => {
    const saved = await saveTab(path);
    if (!saved) return;
    setPendingClose((pending) => pending === path ? null : pending);
    closeTab(path, true);
  };

  const reveal =
    state.reveal !== null && state.reveal.path === activeTab?.path
      ? {
          line: state.reveal.line,
          endLine: state.reveal.endLine,
          nonce: state.reveal.nonce,
        }
      : null;

  const browserState = browser.state.state;

  return (
    <section className="panel editor-area">
      <div className="tabs" role="tablist" aria-label="Vistas del editor">
        <div className={`tab app-tab${view === 'app' ? ' is-active' : ''}`}>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'app'}
            className="tab-label"
            onClick={() => setView('app')}
            data-testid="tab-app"
          >
            <Icon name="browser" /> {browserState?.connected ? 'Navegador' : 'Conexión'}
          </button>

        </div>

        {state.tabs.map((tab) => {
          const isActive = view === 'file' && tab.path === state.activePath;
          return (
            <div key={tab.path} className={`tab${isActive ? ' is-active' : ''}`}>
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                className="tab-label"
                title={tab.path}
                onClick={() => openFileTab(tab.path)}
              >
                <Icon name="file" /> {tab.name}
              </button>
              {tab.status === 'ready' && tab.dirty ? (
                <span className="tab-dirty" title="Sin guardar" aria-label="Sin guardar" />
              ) : null}
              <button
                type="button"
                className="tab-close"
                aria-label={`Cerrar ${tab.name}`}
                onClick={() => requestClose(tab.path, tab.status === 'ready' && tab.dirty)}
              >
                ×
              </button>
            </div>
          );
        })}
      </div>

      {closingTab !== null ? (
        <div className="editor-guard" role="dialog" aria-label="Archivo sin guardar">
          <span className="guard-label">{closingTab.name} tiene cambios sin guardar</span>
          <button type="button" onClick={() => void saveAndClose(closingTab.path)}>
            Guardar y cerrar
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingClose(null);
              closeTab(closingTab.path);
            }}
          >
            Descartar y cerrar
          </button>
          <button type="button" onClick={() => setPendingClose(null)}>
            Cancelar
          </button>
        </div>
      ) : null}

      {view === 'file' && activeTab?.status === 'ready' ? (
        <div className="editor-tools">
          <span className="editor-tools-path" title={activeTab.path}>{activeTab.path}</span>
          {activeTab.externalChange ? (
            <span className="editor-external">Cambió en disco</span>
          ) : null}
          {activeTab.dirty ? <span className="editor-dirty">Sin guardar</span> : null}
          {activeTab.externalChange ? (
            <>
              <button type="button" onClick={() => void reloadTab(activeTab.path)}>
                Recargar
              </button>
              <button type="button" onClick={() => void saveTab(activeTab.path, true)}>
                Guardar encima
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!activeTab.dirty}
              onClick={() => void saveTab(activeTab.path)}
            >
              Guardar · Ctrl+S
            </button>
          )}
        </div>
      ) : null}

      <div className="editor-body">
        <div className={`app-pane${view === 'app' ? ' is-active' : ''}`}>
          <AppView active={view === 'app'} />
        </div>

        {view === 'file' ? (
          activeTab === null ? (
            <EmptyEditor />
          ) : activeTab.status === 'error' ? (
            <div className="editor-message" data-testid="editor-error">
              <p className="empty-title">No se puede abrir {activeTab.name}</p>
              <p className="empty-text">{activeTab.message}</p>
            </div>
          ) : (
            <Suspense fallback={<div className="editor-message" role="status">Cargando editor…</div>}>
              <MonacoPane
                key={activeTab.path}
                value={activeTab.buffer}
                dirty={activeTab.dirty}
                path={activeTab.path}
                reveal={reveal}
                onChange={(buffer) => editTab(activeTab.path, buffer)}
                onSave={() => void saveTab(activeTab.path)}
              />
            </Suspense>
          )
        ) : null}
      </div>

      <div className="editor-foot" hidden={view === 'app' && !browserState?.connected}>
        <span>
          {view === 'app'
            ? (browserState?.currentUrl ?? 'Vista de aplicación')
            : (activeTab?.path ?? 'Sin archivo abierto')}
        </span>
        {view === 'file' ? (
          <span className="editor-foot-right">
            {activeTab?.status === 'ready'
              ? `${formatBytes(activeTab.size)} · ${activeTab.dirty ? 'sin guardar' : 'guardado'}`
              : 'Sin archivo'}
          </span>
        ) : null}
      </div>
    </section>
  );
}
