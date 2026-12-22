import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BROWSER_PANEL_CHANNELS } from '@bdt/protocol';

const electron = vi.hoisted(() => ({ ipcRenderer: { send: vi.fn() } }));
vi.mock('electron', () => electron);

class FakeElement {
  type = '';
  className = '';
  textContent = '';
  title = '';
  listeners = new Map<
    string,
    Array<
      (event: { preventDefault: () => void; stopPropagation: () => void; key?: string }) => void
    >
  >();

  addEventListener(
    name: string,
    listener: (event: {
      preventDefault: () => void;
      stopPropagation: () => void;
      key?: string;
    }) => void,
  ): void {
    const list = this.listeners.get(name) ?? [];
    list.push(listener);
    this.listeners.set(name, list);
  }

  dispatch(
    name: string,
    key?: string,
  ): { preventDefault: ReturnType<typeof vi.fn>; stopPropagation: ReturnType<typeof vi.fn> } {
    const event = { preventDefault: vi.fn(), stopPropagation: vi.fn(), key };
    for (const listener of this.listeners.get(name) ?? []) listener(event);
    return event;
  }
}

vi.stubGlobal('document', { createElement: () => new FakeElement() });

import { codeLink, revealLocation } from './code-link';

beforeEach(() => {
  electron.ipcRenderer.send.mockClear();
});

describe('code links', () => {
  it('no revela ubicaciones inválidas', () => {
    revealLocation(null, 2, null);
    revealLocation('src/app.ts', null, null);
    revealLocation('src/app.ts', 0, null);
    expect(electron.ipcRenderer.send).not.toHaveBeenCalled();
  });

  it('revela el rango completo por el canal existente', () => {
    revealLocation('src/app.ts', 4, 8);
    expect(electron.ipcRenderer.send).toHaveBeenCalledWith(BROWSER_PANEL_CHANNELS.revealLocation, {
      path: 'src/app.ts',
      line: 4,
      endLine: 8,
    });
  });

  it('devuelve texto plano si falta la ubicación', () => {
    const link = codeLink('función', null, 4, null) as unknown as FakeElement;
    expect(link.className).toBe('');
    expect(link.textContent).toBe('función');
    expect(link.listeners.size).toBe(0);
  });

  it('detiene click y teclado antes de revelar', () => {
    const link = codeLink('función', 'src/app.ts', 4, 8) as unknown as FakeElement;
    const click = link.dispatch('click');
    expect(click.preventDefault).toHaveBeenCalledOnce();
    expect(click.stopPropagation).toHaveBeenCalledOnce();
    expect(electron.ipcRenderer.send).toHaveBeenCalledOnce();
    for (const key of ['Enter', ' ']) {
      expect(link.dispatch('keydown', key).stopPropagation).toHaveBeenCalledOnce();
    }
    expect(link.dispatch('keydown', 'Escape').stopPropagation).not.toHaveBeenCalled();
  });
});
