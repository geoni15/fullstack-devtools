import { Icon } from './Icon';
import { useCallback, useState } from 'react';
import type { FileNode } from '@bdt/protocol';
import { useWorkspace } from '../state/workspace-store';

interface TreeBranchProps {
  nodes: FileNode[];
  depth: number;
  expanded: ReadonlySet<string>;
  onToggle(path: string): void;
}

function TreeBranch({ nodes, depth, expanded, onToggle }: TreeBranchProps) {
  const { state, openFile } = useWorkspace();

  return (
    <>
      {nodes.map((node) => {
        const isOpen = expanded.has(node.path);
        const isActive = state.activePath === node.path;
        const handleClick = (): void => {
          if (node.kind === 'dir') {
            onToggle(node.path);
          } else {
            void openFile(node);
          }
        };

        return (
          <div key={node.path}>
            <button
              type="button"
              className={`tree-item${isActive ? ' is-active' : ''}`}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              onClick={handleClick}
              aria-expanded={node.kind === 'dir' ? isOpen : undefined}
              data-testid={`tree-${node.kind}-${node.path}`}
            >
              {node.kind === 'dir'
                ? <span className="tree-caret" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                : <Icon name="file" />}
              <span className="tree-name">{node.name}</span>
            </button>
            {node.kind === 'dir' && isOpen && node.children !== undefined ? (
              <TreeBranch
                nodes={node.children}
                depth={depth + 1}
                expanded={expanded}
                onToggle={onToggle}
              />
            ) : null}
          </div>
        );
      })}
    </>
  );
}

export function Explorer() {
  const { state, openWorkspace } = useWorkspace();
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  const toggle = useCallback((path: string): void => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const snapshot = state.snapshot;
  const rootChildren = snapshot?.tree.children ?? [];

  return (
    <aside className="panel explorer">
      <div className="panel-head">
        <span>Archivos</span>
        {snapshot !== null ? (
          <span className="panel-head-meta">{snapshot.workspace.name}</span>
        ) : null}
      </div>

      <div className="explorer-body">
        {snapshot === null ? (
          <div className="panel-empty">
            <p className="empty-text">Abre un proyecto para explorar archivos y detectar los comandos de inicio.</p>
            <button className="button open-project" type="button" disabled={state.busy}
              onClick={() => void openWorkspace()}>
              <Icon name="folder" /> {state.busy ? 'Abriendo…' : 'Abrir proyecto'}
            </button>
          </div>
        ) : rootChildren.length === 0 ? (
          <div className="panel-empty">
            <p className="empty-text">La carpeta no contiene archivos visibles.</p>
          </div>
        ) : (
          <TreeBranch nodes={rootChildren} depth={0} expanded={expanded} onToggle={toggle} />
        )}
      </div>

      {snapshot !== null ? (
        <div className="panel-foot">
          {snapshot.stats.files} {snapshot.stats.files === 1 ? 'archivo' : 'archivos'}
          {' · '}{snapshot.stats.dirs} {snapshot.stats.dirs === 1 ? 'carpeta' : 'carpetas'}
          {snapshot.stats.truncated ? ' · vista truncada' : ''}
        </div>
      ) : null}
    </aside>
  );
}
