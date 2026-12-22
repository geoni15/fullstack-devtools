export type UiTheme = 'dark' | 'light';

export const WINDOW_OVERLAY_HEIGHT = 40;
export const WORKBENCH_COLORS = {
  dark: {
    bg: '#1f2125', surface: '#191b1e', 'surface-2': '#25282d', 'surface-3': '#30343a',
    'surface-4': '#3b4048', ink: '#ecedf0', 'ink-2': '#c2c7d0', 'ink-3': '#a0a8b4',
    blue: '#74baff', 'blue-field': '#193b59', 'blue-deep': '#075bad', grid: '#34383f',
    violet: '#c4a5ff', green: '#78d8a3', amber: '#edbe72', red: '#ff998c',
    teal: '#64d5cb', cyan: '#6bcee8', magenta: '#ec98c9', 'on-accent': '#091928',
    canvas: '#16181b', rail: '#25282d', void: '#101114', overlay: '#101114ed',
  },
  light: {
    bg: '#ffffff', surface: '#f5f6f8', 'surface-2': '#ebeef2', 'surface-3': '#e1e5eb',
    'surface-4': '#d4dae3', ink: '#20242b', 'ink-2': '#414b58', 'ink-3': '#596576',
    blue: '#005fb8', 'blue-field': '#d9eaff', 'blue-deep': '#064a90', grid: '#d3d8df',
    violet: '#6941b3', green: '#176d42', amber: '#885100', red: '#b52527',
    teal: '#00695e', cyan: '#006780', magenta: '#9a2261', 'on-accent': '#ffffff',
    canvas: '#ffffff', rail: '#ebeef2', void: '#e0e5eb', overlay: '#f5f6f8f5',
  },
} as const;

function themeVariables(theme: UiTheme): string {
  return Object.entries(WORKBENCH_COLORS[theme])
    .map(([name, color]) => `--bdt-${name}: ${color};`)
    .join('\n');
}

export const WINDOW_OVERLAY_COLORS = {
  dark: { color: WORKBENCH_COLORS.dark['surface-2'], symbolColor: WORKBENCH_COLORS.dark.ink },
  light: { color: WORKBENCH_COLORS.light['surface-2'], symbolColor: WORKBENCH_COLORS.light.ink },
} as const;

export type ProvenanceActivation = 'shift' | 'always';
export type ProvenanceOverlay = 'outline' | 'tint' | 'both';
export type ProvenanceKind =
  | 'html'
  | 'frontend'
  | 'json'
  | 'backend'
  | 'sql'
  | 'table'
  | 'unknown';

export interface ProvenanceLegendItem {
  kind: ProvenanceKind;
  label: string;
  pattern: string;
}

export const PROVENANCE_LEGEND: readonly ProvenanceLegendItem[] = [
  { kind: 'html', label: 'HTML/CSS', pattern: 'continuo' },
  { kind: 'frontend', label: 'Frontend', pattern: 'doble' },
  { kind: 'json', label: 'JSON', pattern: 'punteado' },
  { kind: 'backend', label: 'Backend/ruta', pattern: 'guiones largos' },
  { kind: 'sql', label: 'SQL', pattern: 'continuo + punto' },
  { kind: 'table', label: 'Tabla', pattern: 'doble + punto' },
  { kind: 'unknown', label: 'Sin procedencia', pattern: 'discontinuo' },
];

export const VISUAL_CSS = `
:root {
  color-scheme: dark;
  ${themeVariables('dark')}
  --bdt-mono: 'Cascadia Mono', Consolas, monospace;
  --bdt-ui: 'Segoe UI', system-ui, sans-serif;
  --origin-html: var(--bdt-blue);
  --origin-frontend: var(--bdt-violet);
  --origin-json: var(--bdt-cyan);
  --origin-backend: var(--bdt-green);
  --origin-sql: var(--bdt-teal);
  --origin-table: var(--bdt-amber);
  --origin-unknown: var(--bdt-ink-3);
  --flow-send: #58a6ff;
  --flow-receive: #3fb950;
  --flow-gateway: #d29922;
  --flow-server: #bc8cff;
  --flow-read: #7ee2a8;
  --flow-write: #e3b341;
}

:root[data-theme='light'] {
  color-scheme: light;
  ${themeVariables('light')}
  --flow-send: var(--bdt-blue);
  --flow-receive: var(--bdt-green);
  --flow-gateway: var(--bdt-amber);
  --flow-server: var(--bdt-violet);
  --flow-read: #04703f;
  --flow-write: #8a5200;
}

.bdt-origin-legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
  color: var(--bdt-ink-2);
  font-size: 11px;
}

.bdt-origin-key {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.bdt-origin-swatch {
  width: 18px;
  height: 8px;
  border: 2px solid var(--origin);
  background: transparent;
}

.bdt-origin-key[data-kind='frontend'] .bdt-origin-swatch { border-style: double; border-width: 3px; }
.bdt-origin-key[data-kind='json'] .bdt-origin-swatch { border-style: dotted; }
.bdt-origin-key[data-kind='backend'] .bdt-origin-swatch { border-style: dashed; }
.bdt-origin-key[data-kind='sql'] .bdt-origin-swatch { border-bottom-style: dotted; }
.bdt-origin-key[data-kind='table'] .bdt-origin-swatch { border-style: double; border-bottom-style: dotted; }
.bdt-origin-key[data-kind='unknown'] .bdt-origin-swatch { border-style: dashed; opacity: .65; }

.bdt-origin-outline {
  outline: 2px solid var(--origin);
  outline-offset: -2px;
}

.bdt-origin-frontend { --origin: var(--origin-frontend); }
.bdt-origin-json { --origin: var(--origin-json); }
.bdt-origin-backend { --origin: var(--origin-backend); }
.bdt-origin-sql { --origin: var(--origin-sql); }
.bdt-origin-table { --origin: var(--origin-table); }
.bdt-origin-unknown { --origin: var(--origin-unknown); }
.bdt-origin-html { --origin: var(--origin-html); }

[data-provenance-overlay='tint'] .bdt-origin-outline,
[data-provenance-overlay='both'] .bdt-origin-outline {
  background-color: color-mix(in srgb, var(--origin) 22%, transparent);
}

.bdt-origin-frontend.bdt-origin-outline { outline-style: double; outline-width: 3px; }
.bdt-origin-json.bdt-origin-outline { outline-style: dotted; }
.bdt-origin-backend.bdt-origin-outline { outline-style: dashed; }
.bdt-origin-sql.bdt-origin-outline { outline-style: solid; border-bottom: 3px dotted var(--origin); }
.bdt-origin-table.bdt-origin-outline { outline-style: double; outline-width: 3px; border-bottom: 3px dotted var(--origin); }
.bdt-origin-unknown.bdt-origin-outline { outline-style: dashed; opacity: .7; }

.bdt-origin-span {
  color: var(--origin);
  text-decoration-line: underline;
  text-decoration-style: solid;
  text-decoration-thickness: 2px;
  text-underline-offset: 2px;
}

.bdt-origin-frontend.bdt-origin-span { text-decoration-style: double; }
.bdt-origin-json.bdt-origin-span { text-decoration-style: dotted; }
.bdt-origin-backend.bdt-origin-span { text-decoration-style: dashed; }
.bdt-origin-sql.bdt-origin-span { text-decoration-style: solid; text-decoration-color: var(--origin); }
.bdt-origin-table.bdt-origin-span { text-decoration-style: double; }
.bdt-origin-unknown.bdt-origin-span { text-decoration-style: dashed; opacity: .75; }

[data-provenance-overlay='tint'] .bdt-origin-span,
[data-provenance-overlay='both'] .bdt-origin-span {
  background-color: color-mix(in srgb, var(--origin) 20%, transparent);
}
`;

export function applyVisualTheme(theme: UiTheme): void {
  const scope = globalThis as typeof globalThis & {
    document?: { documentElement?: { dataset: Record<string, string> } };
  };
  const root = scope.document?.documentElement;
  if (root !== undefined) root.dataset.theme = theme;
}
