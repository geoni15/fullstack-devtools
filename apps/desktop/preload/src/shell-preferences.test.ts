import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShellPreferences } from '@bdt/protocol';
import { createShellPreferencesController } from './shell-preferences';

const preferences: ShellPreferences = {
  theme: 'dark',
  provenanceActivation: 'shift',
  provenanceOverlay: 'outline',
};

function stubDocument(): { dataset: Record<string, string> } {
  const root = { dataset: {} as Record<string, string> };
  vi.stubGlobal('document', { documentElement: root });
  return root;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('shell preferences controller', () => {
  it('aplica tema y overlay, y activa procedencia con Siempre', () => {
    const root = stubDocument();
    const controller = createShellPreferencesController();
    controller.applyPreferences({ ...preferences, provenanceActivation: 'always' });
    expect(root.dataset).toMatchObject({
      theme: 'dark',
      provenanceOverlay: 'outline',
      provenanceActive: 'true',
    });
    controller.applyPreferences({ ...preferences, theme: 'light', provenanceOverlay: 'tint' });
    expect(root.dataset).toMatchObject({
      theme: 'light',
      provenanceOverlay: 'tint',
      provenanceActive: 'false',
    });
  });

  it('combina Shift con Siempre sin perder el estado de preferencias', () => {
    const root = stubDocument();
    const onShiftHeld = vi.fn();
    const controller = createShellPreferencesController({ onShiftHeld });
    controller.applyPreferences(preferences);
    controller.setShiftHeld(true);
    expect(root.dataset.provenanceActive).toBe('true');
    controller.setShiftHeld(false);
    expect(root.dataset.provenanceActive).toBe('false');
    controller.applyPreferences({ ...preferences, provenanceActivation: 'always' });
    controller.setShiftHeld(false);
    expect(root.dataset.provenanceActive).toBe('true');
    expect(onShiftHeld.mock.calls).toEqual([[true], [false], [false]]);
  });

  it('delega hooks de shell sin fusionar sus responsabilidades', () => {
    stubDocument();
    const onShellState = vi.fn();
    const controller = createShellPreferencesController({ onShellState });
    const state = {
      preferences,
      tools: {},
    } as unknown as Parameters<typeof controller.applyShellState>[0];
    controller.applyShellState(state);
    expect(onShellState).toHaveBeenCalledWith(state);
  });
});
