import { Icon } from './Icon';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  BrowserMode,
  LaunchRequest,
  ProjectSetupDetection,
  StoredLaunchSetup,
} from '@bdt/protocol';
import { bdt } from '../api';
import { useBrowser } from '../state/browser-store';
import { useWorkspace } from '../state/workspace-store';
import { useShell } from '../state/shell-store';

interface AppViewProps {
  active: boolean;
}

interface TouchedFields {
  frontendBase: boolean;
  backendBase: boolean;
  mode: boolean;
  inspectorPort: boolean;
  frontendPort: boolean;
  backendPort: boolean;
  frontendCommand: boolean;
  frontendCwd: boolean;
  backendCommand: boolean;
  backendCwd: boolean;
}

const UNTOUCHED: TouchedFields = {
  frontendBase: false,
  backendBase: false,
  mode: false,
  inspectorPort: false,
  frontendPort: false,
  backendPort: false,
  frontendCommand: false,
  frontendCwd: false,
  backendCommand: false,
  backendCwd: false,
};

function composeUrl(base: string, port: string): string {
  const raw = base.trim();
  if (raw === '') {
    throw new Error('Indica la URL base, por ejemplo http://localhost.');
  }
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(`La URL «${raw}» no es válida.`);
  }
  const trimmedPort = port.trim();
  if (trimmedPort !== '') {
    const value = Number(trimmedPort);
    if (!Number.isInteger(value) || value < 1 || value > 65535) {
      throw new Error('El puerto debe ser un número entero entre 1 y 65535.');
    }
    url.port = String(value);
  }
  return url.toString();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function setupLabel(detection: ProjectSetupDetection | null, detecting: boolean): string {
  if (detecting && detection === null) {
    return 'Buscando package.json en el proyecto…';
  }
  if (detection === null || (detection.packageCount === 0 && detection.frontend === null && detection.backend === null)) {
    return 'Si los servicios ya están en marcha, deja los comandos en blanco.';
  }
  const parts: string[] = [];
  const frontend = detection.frontend;
  if (frontend !== null) {
    const name = frontend.framework ?? frontend.packageName ?? frontend.dir;
    const script = frontend.launchCommand ?? 'sin script de arranque';
    const port = frontend.port === null ? '' : ` · puerto ${String(frontend.port)}`;
    parts.push(`Frontend: ${name} · ${script}${port}`);
  }
  const backend = detection.backend;
  if (backend !== null) {
    const name = backend.framework ?? backend.packageName ?? backend.dir;
    const script = backend.launchCommand ?? 'sin script de arranque';
    const port = backend.port === null ? '' : ` · puerto ${String(backend.port)}`;
    parts.push(`Backend: ${name} · ${script}${port}`);
  }
  if (parts.length === 0) {
    return 'No se detectaron comandos de inicio. Revisa la configuración del proyecto.';
  }
  return parts.join(' — ');
}

export function AppView({ active }: AppViewProps) {
  const { state, connect, focusBrowserWindow, dismissError } = useBrowser();
  const { menuOpen } = useShell();
  const browser = state.state;
  const connected = browser?.connected ?? false;
  const embedded = browser?.config?.mode === 'embedded';
  const workspaceId = useWorkspace().state.snapshot?.workspace.id ?? null;
  const busy = state.busy;
  const [frontendBase, setFrontendBase] = useState('http://localhost');
  const [frontendPort, setFrontendPort] = useState('5173');
  const [frontendCommand, setFrontendCommand] = useState('');
  const [frontendCwd, setFrontendCwd] = useState('');
  const [backendBase, setBackendBase] = useState('http://localhost');
  const [backendPort, setBackendPort] = useState('8080');
  const [backendCommand, setBackendCommand] = useState('');
  const [backendCwd, setBackendCwd] = useState('');
  const [inspectorPort, setInspectorPort] = useState('');
  const [mode, setMode] = useState<BrowserMode>('window');
  const [detected, setDetected] = useState<ProjectSetupDetection | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [usingStored, setUsingStored] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dismissedError, setDismissedError] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const boundsRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const touchedRef = useRef<TouchedFields>({ ...UNTOUCHED });

  useEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const send = (): void => {
      const rect = host.getBoundingClientRect();
      const bounds = {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        visible: active && !menuOpen && connected && embedded && rect.width > 0 && rect.height > 0,
      };
      boundsRef.current = bounds;
      void bdt.setBrowserBounds(bounds).catch(() => undefined);
    };
    const observer = new ResizeObserver(send);
    observer.observe(host);
    window.addEventListener('resize', send);
    send();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', send);
      const last = boundsRef.current;
      if (last.width > 0 && last.height > 0) {
        void bdt.setBrowserBounds({ ...last, visible: false }).catch(() => undefined);
      }
    };
  }, [active, connected, embedded, menuOpen]);

  useEffect(() => {
    let activeDetection = true;
    touchedRef.current = { ...UNTOUCHED };
    setDetected(null);
    setUsingStored(false);
    setLocalError(null);
    setDismissedError(null);

    const applyStored = (stored: StoredLaunchSetup): void => {
      const touched = touchedRef.current;
      if (!touched.frontendBase) setFrontendBase(stored.frontendBase);
      if (!touched.frontendPort) setFrontendPort(stored.frontendPort);
      if (!touched.frontendCommand) setFrontendCommand(stored.frontendCommand);
      if (!touched.frontendCwd) setFrontendCwd(stored.frontendCwd);
      if (!touched.backendBase) setBackendBase(stored.backendBase);
      if (!touched.backendPort) setBackendPort(stored.backendPort);
      if (!touched.backendCommand) setBackendCommand(stored.backendCommand);
      if (!touched.backendCwd) setBackendCwd(stored.backendCwd);
      if (!touched.inspectorPort) setInspectorPort(stored.inspectorPort);
      if (!touched.mode) setMode(stored.mode);
    };

    const apply = (detection: ProjectSetupDetection | null): void => {
      setDetected(detection);
      const touched = touchedRef.current;
      if (!touched.frontendBase) setFrontendBase('http://localhost');
      if (!touched.backendBase) setBackendBase('http://localhost');
      if (!touched.inspectorPort) setInspectorPort('');
      if (!touched.mode) setMode('window');
      const frontend = detection?.frontend ?? null;
      if (frontend === null) {
        if (!touched.frontendPort) setFrontendPort('5173');
        if (!touched.frontendCommand) setFrontendCommand('');
        if (!touched.frontendCwd) setFrontendCwd('');
      } else {
        if (!touched.frontendPort) setFrontendPort(String(frontend.port ?? 5173));
        if (!touched.frontendCommand) {
          setFrontendCommand(frontend.launchCommand ?? '');
        }
        if (!touched.frontendCwd) {
          setFrontendCwd(frontend.launchCwd === '.' ? '' : frontend.launchCwd);
        }
      }
      const backend = detection?.backend ?? null;
      if (backend === null) {
        if (!touched.backendPort) setBackendPort('8080');
        if (!touched.backendCommand) setBackendCommand('');
        if (!touched.backendCwd) setBackendCwd('');
      } else {
        if (!touched.backendPort) setBackendPort(String(backend.port ?? 8080));
        if (!touched.backendCommand) {
          setBackendCommand(backend.launchCommand ?? '');
        }
        if (!touched.backendCwd) {
          setBackendCwd(backend.launchCwd === '.' ? '' : backend.launchCwd);
        }
      }
    };

    const load = async (): Promise<void> => {
      setDetecting(true);
      try {
        const [storedResult, detectionResult] = await Promise.all([
          bdt.loadStoredSetup(),
          bdt.detectProjectSetup(),
        ]);
        if (!activeDetection) return;
        const stored = storedResult.ok ? storedResult.value : null;
        const detection = detectionResult.ok ? detectionResult.value : null;
        setUsingStored(stored !== null);
        if (stored !== null) {
          setDetected(detection);
          applyStored(stored);
        } else {
          apply(detection);
        }
      } catch {
        if (activeDetection) {
          setUsingStored(false);
          apply(null);
        }
      } finally {
        if (activeDetection) setDetecting(false);
      }
    };

    void load();
    return () => {
      activeDetection = false;
    };
  }, [workspaceId]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (busy || detecting) return;
    setLocalError(null);
    setDismissedError(null);
    let frontendUrl: string;
    let backendUrl: string;
    let nodeInspectorPort: number | null = null;
    let frontendLaunch: LaunchRequest | null = null;
    let backendLaunch: LaunchRequest | null = null;
    try {
      frontendUrl = composeUrl(frontendBase, frontendPort);
      backendUrl = composeUrl(backendBase, backendPort);
      const trimmedInspector = inspectorPort.trim();
      if (trimmedInspector !== '') {
        const value = Number(trimmedInspector);
        if (!Number.isInteger(value) || value < 1 || value > 65535) {
          throw new Error('El puerto del inspector de Node debe estar entre 1 y 65535.');
        }
        nodeInspectorPort = value;
      }
      const frontend = frontendCommand.trim();
      if (frontend !== '') {
        frontendLaunch = { command: frontend, cwd: frontendCwd.trim() };
      }
      const backend = backendCommand.trim();
      if (backend !== '') {
        backendLaunch = { command: backend, cwd: backendCwd.trim() };
      }
    } catch (error) {
      setLocalError(errorMessage(error));
      return;
    }
    const stored: StoredLaunchSetup = {
      frontendBase,
      frontendPort,
      frontendCommand,
      frontendCwd,
      backendBase,
      backendPort,
      backendCommand,
      backendCwd,
      inspectorPort,
      mode,
    };
    void bdt.saveStoredSetup(stored).catch(() => undefined);
    void connect(frontendUrl, backendUrl, mode, nodeInspectorPort, frontendLaunch, backendLaunch);
  };

  const computedError = localError ?? state.error ?? browser?.error ?? null;
  const error = computedError === dismissedError ? null : computedError;
  const handleDismiss = (): void => {
    setLocalError(null);
    setDismissedError(computedError);
    dismissError();
  };
  const config = browser?.config ?? null;
  const detectionEvidence =
    detected === null
      ? ''
      : [...(detected.frontend?.evidence ?? []), ...(detected.backend?.evidence ?? [])].join(' · ');

  return (
    <div className="app-view">
      {connected && config !== null ? (
        <>
          {error !== null ? (
            <div className="app-error" data-testid="app-error">
              <span>{error}</span>
              <button type="button" className="button small" onClick={handleDismiss}>
                Descartar
              </button>
            </div>
          ) : null}
          {config.mode === 'window' ? (
            <div className="app-window-panel" data-testid="app-window-panel">
              <div>
                <p className="empty-title">Navegador en otra ventana</p>
                <p className="empty-text">
                  Activa la inspección y selecciona un elemento. En Mapa podrás consultar sus interacciones y peticiones.
                </p>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={() => void focusBrowserWindow()}
                data-testid="app-show-window"
              >
                Mostrar ventana
              </button>
            </div>
          ) : null}
        </>
      ) : (
        <form className="app-connect" onSubmit={handleSubmit} data-testid="app-connect-form">
          <div className="connect-heading">
            <h1>Conectar aplicación local</h1>
            <span className="connect-role-note" data-testid="setup-detection" title={detectionEvidence}>
              {usingStored ? 'Configuración guardada. ' : ''}{setupLabel(detected, detecting)}
            </span>
          </div>

          <div className="connect-mode" role="radiogroup" aria-label="Modo del navegador">
            <span className="connect-role">Navegador</span>
            <label className="mode-option">
              <input
                type="radio"
                name="browser-mode"
                value="window"
                checked={mode === 'window'}
                onChange={() => {
                  touchedRef.current.mode = true;
                  setMode('window');
                }}
                data-testid="mode-window"
              />
              <span>Ventana separada</span>
            </label>
            <label className="mode-option">
              <input
                type="radio"
                name="browser-mode"
                value="embedded"
                checked={mode === 'embedded'}
                onChange={() => {
                  touchedRef.current.mode = true;
                  setMode('embedded');
                }}
                data-testid="mode-embedded"
              />
              <span>Integrado en el IDE</span>
            </label>
          </div>

          <div className="connect-grid">
            <div className="connect-group" role="group" aria-label="Frontend">
              <span className="connect-role"><Icon name="browser" /> Frontend</span>
              <label className="connect-field">
                <span>URL</span>
                <input
                  type="text"
                  value={frontendBase}
                  onChange={(event) => {
                    touchedRef.current.frontendBase = true;
                    setFrontendBase(event.target.value);
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="frontend-url"
                />
              </label>
              <label className="connect-field">
                <span>Puerto</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={frontendPort}
                  onChange={(event) => {
                    touchedRef.current.frontendPort = true;
                    setFrontendPort(event.target.value);
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="frontend-port"
                />
              </label>
              <label className="connect-field">
                <span>Comando de inicio</span>
                <input
                  type="text"
                  value={frontendCommand}
                  onChange={(event) => {
                    touchedRef.current.frontendCommand = true;
                    setFrontendCommand(event.target.value);
                  }}
                  placeholder="npm run dev"
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="frontend-command"
                />
              </label>
              <label className="connect-field">
                <span>Directorio</span>
                <input
                  type="text"
                  value={frontendCwd}
                  onChange={(event) => {
                    touchedRef.current.frontendCwd = true;
                    setFrontendCwd(event.target.value);
                  }}
                  placeholder="."
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="frontend-cwd"
                />
              </label>
            </div>

            <div className="connect-group" role="group" aria-label="Backend">
              <span className="connect-role"><Icon name="server" /> Backend</span>
              <label className="connect-field">
                <span>URL</span>
                <input
                  type="text"
                  value={backendBase}
                  onChange={(event) => {
                    touchedRef.current.backendBase = true;
                    setBackendBase(event.target.value);
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="backend-url"
                />
              </label>
              <label className="connect-field">
                <span>Puerto</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={backendPort}
                  onChange={(event) => {
                    touchedRef.current.backendPort = true;
                    setBackendPort(event.target.value);
                  }}
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="backend-port"
                />
              </label>
              <label className="connect-field">
                <span>Comando de inicio</span>
                <input
                  type="text"
                  value={backendCommand}
                  onChange={(event) => {
                    touchedRef.current.backendCommand = true;
                    setBackendCommand(event.target.value);
                  }}
                  placeholder="npm start"
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="backend-command"
                />
              </label>
              <label className="connect-field">
                <span>Directorio</span>
                <input
                  type="text"
                  value={backendCwd}
                  onChange={(event) => {
                    touchedRef.current.backendCwd = true;
                    setBackendCwd(event.target.value);
                  }}
                  placeholder="."
                  spellCheck={false}
                  autoComplete="off"
                  data-testid="backend-cwd"
                />
              </label>
            </div>
          </div>

          {error !== null ? (
            <div className="app-error" data-testid="app-error">
              <span>{error}</span>
              <button type="button" className="button small" onClick={handleDismiss}>
                Descartar
              </button>
            </div>
          ) : null}

          <label className="inspector-port">
            <span>Puerto del inspector de Node</span>
            <input
              type="text"
              inputMode="numeric"
              value={inspectorPort}
              onChange={(event) => {
                touchedRef.current.inspectorPort = true;
                setInspectorPort(event.target.value);
              }}
              placeholder="automático"
              spellCheck={false}
              autoComplete="off"
              data-testid="inspector-port"
            />
          </label>
          <div className="connect-actions">
            <button
              type="submit"
              className="button primary"
              disabled={busy || detecting}
              data-testid="connect-submit"
            >
              <Icon name="play" /> {busy ? 'Conectando…' : 'Conectar'}
            </button>
            <span className="connect-hint">
              Solo se admiten direcciones locales. Al desconectar se detendrán los procesos que inicie DevTools.
            </span>
          </div>
        </form>
      )}

      <div
        className="app-frame-host"
        ref={hostRef}
        data-testid="app-frame-host"
        hidden={!connected || config?.mode !== 'embedded'}
      />
    </div>
  );
}
