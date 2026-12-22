import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_SHELL_STATE,
  type ShellPreferences,
  type ShellState,
  type ShellToolId,
  type ShellToolState,
  type ShellView,
} from '@bdt/protocol';
import { applyVisualTheme } from '@bdt/protocol';
import { bdt } from '../api';

export interface ShellContextValue {
  state: ShellState;
  menuOpen: boolean;
  setMenuOpen(open: boolean): void;
  setPreferences(preferences: ShellPreferences): Promise<void>;
  updateTool(id: ShellToolId, state: ShellToolState): Promise<void>;
  detach(id: ShellToolId): Promise<void>;
  attach(id: ShellToolId): Promise<void>;
  setView(view: ShellView): Promise<void>;
}

const ShellContext = createContext<ShellContextValue | null>(null);

export function ShellProvider({ children }: { children: ReactNode }): ReactNode {
  const [state, setState] = useState<ShellState>(() => structuredClone(DEFAULT_SHELL_STATE));
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void bdt.getShellState().then((result) => {
      if (active && result.ok) setState(result.value);
    });
    const unsubscribe = bdt.onShellState((next) => {
      if (active) setState(next);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    applyVisualTheme(state.preferences.theme);
    document.documentElement.dataset.provenanceOverlay = state.preferences.provenanceOverlay;
  }, [state.preferences]);

  const setPreferences = useCallback(async (preferences: ShellPreferences) => {
    const result = await bdt.setShellPreferences(preferences);
    if (result.ok) setState(result.value);
  }, []);

  const updateTool = useCallback(async (id: ShellToolId, tool: ShellToolState) => {
    const result = await bdt.setShellTool(id, tool);
    if (result.ok) setState(result.value);
  }, []);

  const detach = useCallback(async (id: ShellToolId) => {
    const result = await bdt.detachShellTool(id);
    if (result.ok) setState(result.value);
  }, []);

  const attach = useCallback(async (id: ShellToolId) => {
    const result = await bdt.attachShellTool(id);
    if (result.ok) setState(result.value);
  }, []);

  const setView = useCallback(async (view: ShellView) => {
    const result = await bdt.setShellView(view);
    if (result.ok) setState(result.value);
  }, []);

  const value = useMemo<ShellContextValue>(
    () => ({ state, menuOpen, setMenuOpen, setPreferences, updateTool, detach, attach, setView }),
    [state, menuOpen, setPreferences, updateTool, detach, attach, setView],
  );

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (value === null) throw new Error('useShell debe usarse dentro de ShellProvider.');
  return value;
}
