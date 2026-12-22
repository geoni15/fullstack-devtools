import type { BrowserWindow, BrowserWindowConstructorOptions } from 'electron';
import { WINDOW_OVERLAY_COLORS, WINDOW_OVERLAY_HEIGHT, type UiTheme } from '@bdt/protocol';

export type WindowFrameOptions = Pick<
  BrowserWindowConstructorOptions,
  'titleBarStyle' | 'titleBarOverlay' | 'backgroundColor'
>;

export function windowFrameOptions(theme: UiTheme): WindowFrameOptions {
  const colors = WINDOW_OVERLAY_COLORS[theme];
  if (process.platform === 'darwin') {
    return {
      titleBarStyle: 'hiddenInset',
      backgroundColor: colors.color,
    };
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: colors.color,
      symbolColor: colors.symbolColor,
      height: WINDOW_OVERLAY_HEIGHT,
    },
    backgroundColor: colors.color,
  };
}

export function applyWindowControlsOverlay(window: BrowserWindow, theme: UiTheme): void {
  if (window.isDestroyed()) return;
  if (process.platform === 'darwin') return;
  const colors = WINDOW_OVERLAY_COLORS[theme];
  window.setTitleBarOverlay({
    color: colors.color,
    symbolColor: colors.symbolColor,
    height: WINDOW_OVERLAY_HEIGHT,
  });
}
