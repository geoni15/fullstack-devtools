import { Icon } from './components/Icon';
import {
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { ShellSide, ShellState, ShellToolState } from '@bdt/protocol';
import { BottomPanel } from './components/BottomPanel';
import { DockPanel } from './components/DockPanel';
import { EditorArea } from './components/EditorArea';
import { Explorer } from './components/Explorer';
import { MapDetailPanel, MapTracesPanel } from './components/MapToolsPanels';
import { MapTimelinePanel } from './components/MapTimelinePanel';
import { MapView } from './components/MapView';
import { StatusBar } from './components/StatusBar';
import { TitleBar } from './components/TitleBar';
import { useShell } from './state/shell-store';

type DockToolId = 'explorer' | 'console' | 'map-traces' | 'map-detail';
type ShellStyle = CSSProperties & Record<`--${string}`, string | number>;

interface DockDefinition {
  id: DockToolId;
  title: string;
  initialSide: Exclude<ShellSide, 'floating'>;
}

interface WorkspaceGeometry {
  width: number;
  height: number;
  screenX: number;
  screenY: number;
}

const DOCK_DEFINITIONS: readonly DockDefinition[] = [
  { id: 'explorer', title: 'Explorador', initialSide: 'left' },
  { id: 'console', title: 'Panel inferior', initialSide: 'bottom' },
  { id: 'map-traces', title: 'Interacciones', initialSide: 'left' },
  { id: 'map-detail', title: 'Detalle del mapa', initialSide: 'right' },
];

const TOOL_LABELS: Record<DockToolId, string> = {
  explorer: 'Explorador',
  console: 'Panel inferior',
  'map-traces': 'Interacciones',
  'map-detail': 'Detalle del mapa',
};

function isDockTool(value: string | null): value is DockToolId {
  return value === 'explorer' || value === 'console' || value === 'map-traces' || value === 'map-detail';
}

function toolContent(id: DockToolId, view: ShellState['view']): ReactNode {
  switch (id) {
    case 'explorer':
      return <Explorer />;
    case 'console':
      return view === 'map' ? <MapTimelinePanel /> : <BottomPanel />;
    case 'map-traces':
      return <MapTracesPanel />;
    case 'map-detail':
      return <MapDetailPanel />;
  }
}

function sortTools(tools: DockDefinition[], state: Record<DockToolId, ShellToolState>): DockDefinition[] {
  const position = new Map(DOCK_DEFINITIONS.map((tool, index) => [tool.id, index]));
  return [...tools].sort((left, right) => {
    const byOrder = state[left.id].order - state[right.id].order;
    return byOrder !== 0 ? byOrder : (position.get(left.id) ?? 0) - (position.get(right.id) ?? 0);
  });
}

function fitSideWidths(left: number, right: number, workspaceWidth: number): [number, number] {
  if (workspaceWidth < 760) {
    const maximum = Math.max(0, workspaceWidth * 0.46);
    return [Math.min(left, maximum), Math.min(right, maximum)];
  }
  const available = Math.max(0, workspaceWidth - 280);
  const total = left + right;
  if (total <= available) return [left, right];
  const scale = total === 0 ? 0 : available / total;
  return [Math.floor(left * scale), Math.floor(right * scale)];
}

function fitRowHeights(top: number, bottom: number, workspaceHeight: number): [number, number] {
  const editorMinimum = workspaceHeight < 420 ? 120 : 180;
  const available = Math.max(0, workspaceHeight - editorMinimum);
  const total = top + bottom;
  if (total <= available) return [top, bottom];
  const scale = total === 0 ? 0 : available / total;
  return [Math.floor(top * scale), Math.floor(bottom * scale)];
}

function DetachedToolFrame({ id }: { id: DockToolId }) {
  const { state, attach } = useShell();
  return (
    <div className="detached-shell">
      <header className="detached-toolbar">
        <span className="brand-mark"><Icon name="flow" /></span>
        <div className="detached-tool-name">
          <strong>{TOOL_LABELS[id]}</strong>
          <span>Herramienta desprendida</span>
        </div>
        <button type="button" className="button small" onClick={() => void attach(id)}>
          Reacoplar
        </button>
      </header>
      <main className="detached-tool-body">{toolContent(id, state.view)}</main>
    </div>
  );
}

function MainShell() {
  const { state } = useShell();
  const workspaceRef = useRef<HTMLElement | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceGeometry>({
    width: 0,
    height: 0,
    screenX: window.screenX,
    screenY: window.screenY,
  });

  useLayoutEffect(() => {
    const element = workspaceRef.current;
    if (element === null) return;
    const measure = (): void => {
      const rect = element.getBoundingClientRect();
      const next = {
        width: rect.width,
        height: rect.height,
        screenX: rect.left + window.screenX,
        screenY: rect.top + window.screenY,
      };
      setWorkspace((previous) =>
        previous.width === next.width &&
        previous.height === next.height &&
        previous.screenX === next.screenX &&
        previous.screenY === next.screenY
          ? previous
          : next,
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    measure();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  const activeDefinitions = DOCK_DEFINITIONS.filter((definition) =>
    state.view === 'map'
      ? definition.id === 'console' || definition.id === 'map-traces' || definition.id === 'map-detail'
      : definition.id !== 'map-traces' && definition.id !== 'map-detail',
  );
  const attached = activeDefinitions.filter((definition) => !state.tools[definition.id].detached);
  const visible = attached.filter((definition) => !state.tools[definition.id].hidden);
  const leftTools = sortTools(
    visible.filter((definition) => state.tools[definition.id].side === 'left'),
    state.tools,
  );
  const rightTools = sortTools(
    visible.filter((definition) => state.tools[definition.id].side === 'right'),
    state.tools,
  );
  const topTools = sortTools(
    visible.filter(
      (definition) => state.tools[definition.id].side === 'bottom' && state.tools[definition.id].order > 0,
    ),
    state.tools,
  );
  const bottomTools = sortTools(
    visible.filter(
      (definition) => state.tools[definition.id].side === 'bottom' && state.tools[definition.id].order === 0,
    ),
    state.tools,
  );

  const rawLeft = leftTools.reduce((width, tool) => Math.max(width, state.tools[tool.id].width), 0);
  const rawRight = rightTools.reduce((width, tool) => Math.max(width, state.tools[tool.id].width), 0);
  const rawTop = topTools.reduce((height, tool) => height + state.tools[tool.id].height, 0);
  const rawBottom = bottomTools.reduce((height, tool) => height + state.tools[tool.id].height, 0);
  const [leftWidth, rightWidth] = workspace.width === 0
    ? [rawLeft, rawRight]
    : fitSideWidths(rawLeft, rawRight, workspace.width);
  const [topHeight, bottomHeight] = workspace.height === 0
    ? [rawTop, rawBottom]
    : fitRowHeights(rawTop, rawBottom, workspace.height);
  const sideHeight = Math.max(0, workspace.height - topHeight - bottomHeight);
  const layouts = new Map<DockToolId, CSSProperties>();

  const layoutSide = (tools: DockDefinition[], side: 'left' | 'right'): void => {
    if (tools.length === 0) return;
    const gap = 2;
    const segment = Math.max(0, (sideHeight - gap * (tools.length - 1)) / tools.length);
    const width = Math.max(0, (side === 'left' ? leftWidth : rightWidth) - gap);
    tools.forEach((tool, index) => {
      layouts.set(tool.id, {
        left: side === 'left' ? 0 : Math.max(0, workspace.width - rightWidth + gap),
        top: topHeight + index * (segment + gap),
        width,
        height: segment,
      });
    });
  };

  const layoutBottom = (tools: DockDefinition[], above: boolean, groupHeight: number): void => {
    if (tools.length === 0) return;
    const gap = 2;
    const usable = Math.max(0, groupHeight - gap * (tools.length - 1));
    const totalWeight = tools.reduce((sum, tool) => sum + state.tools[tool.id].height, 0);
    let cursor = above ? 0 : Math.max(0, workspace.height - groupHeight);
    tools.forEach((tool) => {
      const weight = state.tools[tool.id].height;
      const height = totalWeight === 0 ? usable / tools.length : (usable * weight) / totalWeight;
      layouts.set(tool.id, {
        left: 0,
        top: cursor,
        width: workspace.width,
        height,
      });
      cursor += height + gap;
    });
  };

  layoutSide(leftTools, 'left');
  layoutSide(rightTools, 'right');
  layoutBottom(topTools, true, topHeight);
  layoutBottom(bottomTools, false, bottomHeight);

  const shellStyle: ShellStyle = {
    '--explorer-w': `${state.tools.explorer.width}px`,
    '--console-h': `${state.tools.console.height}px`,
    '--left-w': `${leftWidth}px`,
    '--right-w': `${rightWidth}px`,
    '--top-h': `${topHeight}px`,
    '--bottom-h': `${bottomHeight}px`,
    '--shell-screen-x': `${workspace.screenX}px`,
    '--shell-screen-y': `${workspace.screenY}px`,
  };

  return (
    <div className="app-shell">
      <TitleBar />
      <main
        ref={workspaceRef}
        className="app-main shell-workspace"
        data-shell-workspace=""
        data-narrow={workspace.width < 760}
        style={shellStyle}
      >
        <div className="app-layout" hidden={state.view !== 'app'} aria-hidden={state.view !== 'app'}>
          <section
            className="editor-region"
            aria-label="Editor y aplicación"
            style={{
              left: 'var(--left-w)',
              right: 'var(--right-w)',
              top: 'var(--top-h)',
              bottom: 'var(--bottom-h)',
            }}
          >
            <EditorArea />
          </section>
        </div>
        {state.view === 'map' ? <MapView active /> : null}
        {activeDefinitions.map((definition) => (
          <DockPanel
            key={definition.id}
            id={definition.id}
            title={definition.title}
            initialSide={definition.initialSide}
            style={layouts.get(definition.id)}
          >
            {toolContent(definition.id, state.view)}
          </DockPanel>
        ))}
      </main>
      <StatusBar />
    </div>
  );
}

export function App() {
  useLayoutEffect(() => {
    document.documentElement.dataset.platform = /Mac/i.test(navigator.platform) ? 'mac' : 'standard';
  }, []);
  const requestedTool = new URLSearchParams(window.location.search).get('tool');
  return isDockTool(requestedTool) ? <DetachedToolFrame id={requestedTool} /> : <MainShell />;
}
