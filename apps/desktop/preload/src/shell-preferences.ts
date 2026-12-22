import { applyVisualTheme, type ShellPreferences, type ShellState } from '@bdt/protocol';

interface ShellPreferencesHooks {
  onShellState?: (state: ShellState) => void;
  onShiftHeld?: (held: boolean) => void;
}

interface ShellPreferencesController {
  applyPreferences(preferences: ShellPreferences): void;
  applyShellState(state: ShellState): void;
  setShiftHeld(held: boolean): void;
  syncProvenanceActive(): void;
}

export function createShellPreferencesController(
  hooks: ShellPreferencesHooks = {},
): ShellPreferencesController {
  let shellPreferences: ShellPreferences | null = null;
  let shiftHeld = false;

  const syncProvenanceActive = (): void => {
    const active = shellPreferences?.provenanceActivation === 'always' || shiftHeld;
    document.documentElement.dataset.provenanceActive = active ? 'true' : 'false';
  };

  const applyPreferences = (preferences: ShellPreferences): void => {
    shellPreferences = preferences;
    applyVisualTheme(preferences.theme);
    document.documentElement.dataset.provenanceOverlay = preferences.provenanceOverlay;
    syncProvenanceActive();
  };

  return {
    applyPreferences,
    applyShellState(state) {
      applyPreferences(state.preferences);
      hooks.onShellState?.(state);
    },
    setShiftHeld(held) {
      shiftHeld = held;
      hooks.onShiftHeld?.(held);
      syncProvenanceActive();
    },
    syncProvenanceActive,
  };
}
