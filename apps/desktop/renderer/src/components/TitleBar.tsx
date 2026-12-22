import { Icon } from './Icon';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  PROVENANCE_LEGEND,
  type ShellPreferences,
  type ShellToolId,
} from '@bdt/protocol';
import { bdt } from '../api';
import { useShell } from '../state/shell-store';
import { useWorkspace } from '../state/workspace-store';

const WINDOW_TOOLS: readonly { id: ShellToolId; label: string }[] = [
  { id: 'explorer', label: 'Explorador' },
  { id: 'inspector', label: 'Inspector' },
  { id: 'console', label: 'Panel inferior' },
  { id: 'map-traces', label: 'Interacciones' },
  { id: 'map-detail', label: 'Detalle del mapa' },
];

interface MenuDropdownProps {
  label: string;
  children(close: () => void): ReactNode;
}

function MenuDropdown({ label, children }: MenuDropdownProps) {
  const [open, setOpen] = useState(false);
  const { setMenuOpen } = useShell();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const pendingFocus = useRef<'first' | 'last' | null>(null);
  const triggerId = useId();
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    setMenuOpen(true);
    const outside = (event: PointerEvent): void => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    };
    const closeOnBlur = (): void => setOpen(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('blur', closeOnBlur);
    return () => {
      setMenuOpen(false);
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('blur', closeOnBlur);
    };
  }, [open, setMenuOpen]);

  useEffect(() => {
    if (!open || pendingFocus.current === null) return;
    const items = menuRef.current?.querySelectorAll<HTMLButtonElement>(
      '[role^="menuitem"]:not(:disabled)',
    );
    const target = pendingFocus.current === 'first' ? items?.[0] : items?.[items.length - 1];
    target?.focus();
    pendingFocus.current = null;
  }, [open]);

  const close = (): void => setOpen(false);
  const closeAndFocus = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };
  const openAt = (edge: 'first' | 'last'): void => {
    pendingFocus.current = edge;
    setOpen(true);
  };
  const handleMenuKey = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? [],
    );
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeAndFocus();
      return;
    }
    if (event.key === 'Tab') {
      close();
      return;
    }
    let next: number;
    if (event.key === 'ArrowDown') next = (current + 1) % items.length;
    else if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = items.length - 1;
    else return;
    event.preventDefault();
    items[next]?.focus();
  };

  return (
    <div className="menu-dropdown" ref={rootRef}>
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className="menubar-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            openAt('first');
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            openAt('last');
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            closeAndFocus();
          }
        }}
      >
        {label}
      </button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          className="shell-menu"
          role="menu"
          aria-labelledby={triggerId}
          onKeyDown={handleMenuKey}
        >
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

interface MenuItemProps {
  children: ReactNode;
  close(): void;
  onClick(): void;
  disabled?: boolean;
  role?: 'menuitem' | 'menuitemradio' | 'menuitemcheckbox';
  checked?: boolean;
}

function MenuItem({ children, close, onClick, disabled, role = 'menuitem', checked }: MenuItemProps) {
  return (
    <button
      type="button"
      className="menu-item"
      role={role}
      aria-checked={role === 'menuitem' ? undefined : checked}
      disabled={disabled}
      onClick={() => {
        onClick();
        close();
      }}
    >
      {children}
    </button>
  );
}

function MenuSeparator() {
  return <div className="menu-separator" role="separator" />;
}

function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="menu-label" role="presentation">{children}</div>;
}

function AboutDialog({ onClose }: { onClose(): void }) {
  const { setMenuOpen } = useShell();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    setMenuOpen(true);
    dialog?.showModal();
    return () => {
      dialog?.close();
      setMenuOpen(false);
    };
  }, [setMenuOpen]);
  return (
    <dialog
      ref={dialogRef}
      className="shell-dialog"
      aria-labelledby="about-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="shell-dialog-inner">
        <h2 id="about-title">Fullstack DevTools</h2>
        <p>Conecta tu aplicación local y activa la inspección en el navegador. Mantén Shift para ver de dónde viene un dato y pulsa Ctrl para fijar el detalle y abrir el código.</p>
        <p>Las capturas permanecen en memoria. La aplicación recuerda el tema, la vista y la posición de los paneles.</p>
        <button type="button" className="button primary" onClick={onClose} autoFocus>
          Entendido
        </button>
      </div>
    </dialog>
  );
}

export function TitleBar() {
  const { state: workspace, openWorkspace, saveTab } = useWorkspace();
  const { state: shell, setPreferences, updateTool, detach, attach, setView } = useShell();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [mcpEnabled, setMcpEnabled] = useState<boolean | null>(null);
  const [mcpError, setMcpError] = useState(false);
  useEffect(() => {
    let current = true;
    let received = false;
    const unsubscribe = bdt.onMcpEnabled((enabled) => {
      received = true;
      setMcpEnabled(enabled);
    });
    void bdt.getMcpEnabled().then((result) => {
      if (current && !received && result.ok) setMcpEnabled(result.value);
    }).catch(() => undefined);
    return () => {
      current = false;
      unsubscribe();
    };
  }, []);
  const activeTab = workspace.tabs.find((tab) => tab.path === workspace.activePath) ?? null;
  const canSave = activeTab?.status === 'ready' && activeTab.dirty;
  const preferences = shell.preferences;
  const quickPanels: Array<'map-traces' | 'map-detail' | 'explorer' | 'console'> = shell.view === 'map'
    ? ['map-traces', 'console', 'map-detail']
    : ['explorer', 'console'];

  const changePreferences = (patch: Partial<ShellPreferences>): void => {
    void setPreferences({ ...preferences, ...patch });
  };
  const toggleVisibility = (id: ShellToolId): void => {
    const tool = shell.tools[id];
    void updateTool(id, { ...tool, hidden: !tool.hidden });
  };
  const toggleDetached = (id: ShellToolId): void => {
    void (shell.tools[id].detached ? attach(id) : detach(id));
  };
  const saveActive = (): void => {
    if (activeTab?.status === 'ready' && activeTab.dirty) void saveTab(activeTab.path);
  };
  const toggleMcp = (): void => {
    void bdt.setMcpEnabled(mcpEnabled !== true).then((result) => {
      setMcpError(!result.ok);
      if (result.ok) setMcpEnabled(result.value);
    }).catch(() => setMcpError(true));
  };

  return (
    <header className="titlebar" aria-label="Barra principal">
      <div className="brand" role="img" aria-label="Fullstack DevTools" title="Fullstack DevTools">
        <Icon name="flow" /><span>Fullstack DevTools</span>
      </div>

      <nav className="view-nav" aria-label="Vistas principales">
        <button
          type="button"
          className={shell.view === 'app' ? 'is-active' : ''}
          aria-pressed={shell.view === 'app'}
          onClick={() => void setView('app')}
          data-testid="view-app"
        >
          <Icon name="browser" /> Aplicación
        </button>
        <button
          type="button"
          className={shell.view === 'map' ? 'is-active' : ''}
          aria-pressed={shell.view === 'map'}
          onClick={() => void setView('map')}
          data-testid="view-map"
        >
          <Icon name="map" /> Mapa
        </button>
      </nav>

      <nav className="menubar" aria-label="Menú de la aplicación">
        <MenuDropdown label="Archivo">
          {(close) => (
            <MenuItem close={close} onClick={() => void openWorkspace()} disabled={workspace.busy}>
              {workspace.busy ? 'Abriendo proyecto…' : 'Abrir proyecto…'}
            </MenuItem>
          )}
        </MenuDropdown>
        <MenuDropdown label="Edición">
          {(close) => (
            <MenuItem close={close} onClick={saveActive} disabled={!canSave}>
              Guardar cambios · Ctrl+S
            </MenuItem>
          )}
        </MenuDropdown>
        <MenuDropdown label="Ventana">
          {(close) => (
            <>
              <MenuItem close={close} onClick={() => toggleDetached('map')}>
                {shell.tools.map.detached ? 'Reacoplar mapa' : 'Desprender mapa'}
              </MenuItem>
              <MenuItem close={() => undefined} onClick={toggleMcp} role="menuitemcheckbox" checked={mcpEnabled === true}>
                Acceso local por MCP
              </MenuItem>
              {mcpError ? <MenuLabel>No se pudo cambiar el acceso MCP.</MenuLabel> : null}
              <MenuSeparator />
              <MenuLabel>Herramientas</MenuLabel>
              {WINDOW_TOOLS.map(({ id, label }) => {
                const tool = shell.tools[id];
                const mapSideTool = id === 'map-traces' || id === 'map-detail';
                const visible = mapSideTool
                  ? !tool.hidden && (shell.view === 'map' || tool.detached)
                  : !tool.hidden;
                return (
                  <div className="menu-tool-row" role="none" key={id}>
                    <button
                      type="button"
                      className="menu-item"
                      role="menuitemcheckbox"
                      aria-checked={visible}
                      onClick={() => {
                        if (mapSideTool && shell.view !== 'map' && !tool.detached) {
                          void setView('map');
                          if (tool.hidden) toggleVisibility(id);
                        } else toggleVisibility(id);
                      }}
                    >
                      <span className={`menu-check${visible ? ' is-checked' : ''}`} aria-hidden="true" />
                      <span>{label}</span>
                      <span className="menu-state">
                        {tool.hidden ? 'oculto' : tool.detached ? 'desprendido' : 'visible'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="menu-item menu-tool-action"
                      role="menuitem"
                      onClick={() => toggleDetached(id)}
                    >
                      {tool.detached ? 'Reacoplar' : 'Desprender'}
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </MenuDropdown>
        <MenuDropdown label="Ver">
          {() => (
            <>
              <MenuLabel>Tema</MenuLabel>
              <MenuItem
                close={() => undefined}
                role="menuitemradio"
                checked={preferences.theme === 'dark'}
                onClick={() => changePreferences({ theme: 'dark' })}
              >
                Oscuro
              </MenuItem>
              <MenuItem
                close={() => undefined}
                role="menuitemradio"
                checked={preferences.theme === 'light'}
                onClick={() => changePreferences({ theme: 'light' })}
              >
                Claro
              </MenuItem>
              <MenuSeparator />
              <MenuLabel>Contorno de procedencia</MenuLabel>
              {([
                ['outline', 'Contornos'],
                ['tint', 'Tinte'],
                ['both', 'Ambos'],
              ] as const).map(([value, label]) => (
                <MenuItem
                  key={value}
                  close={() => undefined}
                  role="menuitemradio"
                  checked={preferences.provenanceOverlay === value}
                  onClick={() => changePreferences({ provenanceOverlay: value })}
                >
                  {label}
                </MenuItem>
              ))}
              <MenuSeparator />
              <div className="bdt-origin-legend" role="none">
                {PROVENANCE_LEGEND.map((item) => (
                  <span
                    key={item.kind}
                    className="bdt-origin-key"
                    data-kind={item.kind}
                    style={{ '--origin': `var(--origin-${item.kind})` } as CSSProperties}
                    title={item.pattern}
                  >
                    <span className="bdt-origin-swatch" aria-hidden="true" />
                    {item.label}
                  </span>
                ))}
              </div>
            </>
          )}
        </MenuDropdown>
        <MenuDropdown label="Ayuda">
          {(close) => (
            <MenuItem close={close} onClick={() => setAboutOpen(true)}>
              Acerca de Fullstack DevTools
            </MenuItem>
          )}
        </MenuDropdown>
      </nav>

      <span className="titlebar-spacer" />
      <div className="layout-tools" role="group" aria-label="Paneles">
        {quickPanels.map((id) => {
          const label = WINDOW_TOOLS.find((entry) => entry.id === id)?.label ?? id;
          const tool = shell.tools[id];
          const action = `${tool.hidden ? 'Mostrar' : 'Ocultar'} ${label}`;
          return (
            <button type="button" key={id} title={action} aria-label={action}
              aria-pressed={!tool.hidden} onClick={() => toggleVisibility(id)}>
              <Icon name={id === 'console' ? 'bottom' : id === 'map-detail' ? 'right' : 'dock'} />
            </button>
          );
        })}
      </div>
      {aboutOpen ? <AboutDialog onClose={() => setAboutOpen(false)} /> : null}
    </header>
  );
}
