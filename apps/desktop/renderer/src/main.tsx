import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { VISUAL_CSS } from '@bdt/protocol';
import { App } from './App';
import { BrowserProvider } from './state/browser-store';
import { WorkspaceProvider } from './state/workspace-store';
import { ShellProvider } from './state/shell-store';
import { MapToolsProvider } from './state/map-tools-store';
import './styles.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('No se encontró el contenedor raíz de la interfaz.');
}

const visualStyle = document.createElement('style');
visualStyle.dataset.bdtVisual = '';
visualStyle.textContent = VISUAL_CSS;
document.head.append(visualStyle);

createRoot(container).render(
  <StrictMode>
    <ShellProvider>
      <WorkspaceProvider>
        <BrowserProvider>
          <MapToolsProvider>
            <App />
          </MapToolsProvider>
        </BrowserProvider>
      </WorkspaceProvider>
    </ShellProvider>
  </StrictMode>,
);
