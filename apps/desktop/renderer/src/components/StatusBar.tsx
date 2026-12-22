import { useWorkspace } from '../state/workspace-store';
import { useEffect, useState } from 'react';
import { useBrowser } from '../state/browser-store';
import { bdt } from '../api';

export function StatusBar() {
  const { state } = useWorkspace();
  const snapshot = state.snapshot;
  const browser = useBrowser().state.state;
  const [activity, setActivity] = useState('');
  useEffect(() => bdt.onMcpActivity(setActivity), []);

  return (
    <footer className="statusbar">
      <span className="statusbar-root" title={snapshot?.workspace.rootPath ?? ''}>
        {snapshot?.workspace.rootPath ?? 'Sin proyecto abierto'}
      </span>
      <span className="statusbar-spacer" />
      {browser?.connected ? (
        <span className="statusbar-item" data-active={browser.inspectionEnabled}>
          {browser.inspectionEnabled ? 'Inspección activa' : 'Inspección inactiva'}
        </span>
      ) : null}
      {activity ? <span className="statusbar-item" role="status">MCP · {activity}</span> : null}
      {snapshot !== null ? (
        <span className="statusbar-item">
          {snapshot.watcher === 'active' ? 'Observando cambios' : 'Observador inactivo'}
        </span>
      ) : null}
    </footer>
  );
}
