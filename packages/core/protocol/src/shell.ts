import { z } from 'zod';
import type { ProvenanceActivation, ProvenanceOverlay, UiTheme } from './visual';

export type ShellToolId =
  | 'explorer'
  | 'inspector'
  | 'console'
  | 'map'
  | 'map-traces'
  | 'map-detail';

export type ShellSide = 'left' | 'right' | 'bottom' | 'floating';
export type ShellView = 'app' | 'map';

export interface ShellRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ShellToolState {
  side: ShellSide;
  width: number;
  height: number;
  order: number;
  hidden: boolean;
  detached: boolean;
  rect: ShellRect | null;
}

export interface ShellPreferences {
  theme: UiTheme;
  provenanceActivation: ProvenanceActivation;
  provenanceOverlay: ProvenanceOverlay;
}

export interface ShellState {
  preferences: ShellPreferences;
  tools: Record<ShellToolId, ShellToolState>;
  view: ShellView;
}

export const SHELL_TOOL_IDS: readonly ShellToolId[] = [
  'explorer',
  'inspector',
  'console',
  'map',
  'map-traces',
  'map-detail',
];

export const SHELL_CHANNELS = {
  getState: 'shell:get-state',
  setPreferences: 'shell:set-preferences',
  setTool: 'shell:set-tool',
  detach: 'shell:detach',
  attach: 'shell:attach',
  setView: 'shell:set-view',
  state: 'shell:state',
  toolClosed: 'shell:tool-closed',
} as const;

export const SHELL_PREFERENCES_SCHEMA = z.strictObject({
  theme: z.enum(['dark', 'light']),
  provenanceActivation: z.enum(['shift', 'always']),
  provenanceOverlay: z.enum(['outline', 'tint', 'both']),
});

export const SHELL_RECT_SCHEMA = z.strictObject({
  x: z.number().int().min(-20000).max(20000),
  y: z.number().int().min(-20000).max(20000),
  width: z.number().int().min(160).max(20000),
  height: z.number().int().min(120).max(20000),
});

export const SHELL_TOOL_STATE_SCHEMA = z.strictObject({
  side: z.enum(['left', 'right', 'bottom', 'floating']),
  width: z.number().int().min(160).max(20000),
  height: z.number().int().min(120).max(20000),
  order: z.number().int().min(0).max(20),
  hidden: z.boolean(),
  detached: z.boolean(),
  rect: SHELL_RECT_SCHEMA.nullable(),
});

export const SHELL_TOOL_UPDATE_SCHEMA = z.strictObject({
  id: z.enum(SHELL_TOOL_IDS),
  state: SHELL_TOOL_STATE_SCHEMA,
});

export const SHELL_TOOL_ID_SCHEMA = z.enum(SHELL_TOOL_IDS);

export const SHELL_VIEW_SCHEMA = z.enum(['app', 'map']);

export const SHELL_STATE_SCHEMA = z.strictObject({
  preferences: SHELL_PREFERENCES_SCHEMA,
  tools: z.strictObject({
    explorer: SHELL_TOOL_STATE_SCHEMA,
    inspector: SHELL_TOOL_STATE_SCHEMA,
    console: SHELL_TOOL_STATE_SCHEMA,
    map: SHELL_TOOL_STATE_SCHEMA,
    'map-traces': SHELL_TOOL_STATE_SCHEMA,
    'map-detail': SHELL_TOOL_STATE_SCHEMA,
  }),
  view: SHELL_VIEW_SCHEMA,
});

export const DEFAULT_SHELL_STATE: ShellState = {
  preferences: {
    theme: 'dark',
    provenanceActivation: 'shift',
    provenanceOverlay: 'both',
  },
  tools: {
    explorer: {
      side: 'left',
      width: 260,
      height: 480,
      order: 0,
      hidden: false,
      detached: false,
      rect: null,
    },
    inspector: {
      side: 'right',
      width: 320,
      height: 480,
      order: 0,
      hidden: false,
      detached: false,
      rect: null,
    },
    console: {
      side: 'bottom',
      width: 900,
      height: 220,
      order: 0,
      hidden: false,
      detached: false,
      rect: null,
    },
    map: {
      side: 'right',
      width: 1280,
      height: 820,
      order: 0,
      hidden: true,
      detached: false,
      rect: null,
    },
    'map-traces': {
      side: 'left',
      width: 220,
      height: 600,
      order: 0,
      hidden: false,
      detached: false,
      rect: null,
    },
    'map-detail': {
      side: 'right',
      width: 280,
      height: 600,
      order: 0,
      hidden: true,
      detached: false,
      rect: null,
    },
  },
  view: 'app',
};
