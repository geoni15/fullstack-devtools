import type { CSSProperties } from 'react';
import type { ShellRect, ShellSide, ShellToolId, ShellToolState } from '@bdt/protocol';

export type DockToolId = Extract<ShellToolId, 'explorer' | 'console' | 'map-traces' | 'map-detail'>;
export type DockSide = Exclude<ShellSide, 'floating'>;
export type DropTarget = 'left' | 'right' | 'bottom-above' | 'bottom-below';
export type ResizeEdge = 'left' | 'right' | 'top' | 'bottom' | 'corner';

export interface DockBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface WorkspaceGeometry {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
  screenLeft: number;
  screenTop: number;
}

export interface DragSession {
  pointerId: number;
  startX: number;
  startY: number;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  rect: ShellRect;
  target: DropTarget | null;
  moved: boolean;
  workspace: WorkspaceGeometry;
}

export interface ResizeSession {
  pointerId: number;
  edge: ResizeEdge;
  startX: number;
  startY: number;
  width: number;
  height: number;
  rect: ShellRect;
  workspace: WorkspaceGeometry;
}

export const DOCK_MIN_WIDTH = 180;
export const DOCK_MAX_WIDTH = 720;
export const DOCK_MIN_HEIGHT = 140;
export const DOCK_MAX_HEIGHT = 560;
export const DOCK_DRAG_THRESHOLD = 4;

const VIEWPORT_INSET = 8;
const FLOAT_OFFSET: Record<DockToolId, number> = {
  explorer: 0,
  console: 28,
  'map-traces': 56,
  'map-detail': 84,
};
const DROP_LABELS: Record<DropTarget, string> = {
  left: 'Acoplar a la izquierda',
  right: 'Acoplar a la derecha',
  'bottom-above': 'Acoplar sobre el editor',
  'bottom-below': 'Acoplar bajo el editor',
};

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

export function workspaceFromBounds(
  bounds: DockBounds,
  screenX: number,
  screenY: number,
): WorkspaceGeometry {
  return {
    left: bounds.left,
    top: bounds.top,
    right: bounds.right,
    bottom: bounds.bottom,
    width: bounds.width,
    height: bounds.height,
    screenLeft: bounds.left + screenX,
    screenTop: bounds.top + screenY,
  };
}

export function resizeLimits(
  floating: boolean,
  workspace: WorkspaceGeometry | null,
): { maxWidth: number; maxHeight: number } {
  if (workspace === null) {
    return { maxWidth: DOCK_MAX_WIDTH, maxHeight: DOCK_MAX_HEIGHT };
  }
  if (floating) {
    return {
      maxWidth: Math.max(DOCK_MIN_WIDTH, workspace.width - 16),
      maxHeight: Math.max(DOCK_MIN_HEIGHT, workspace.height - 16),
    };
  }
  return {
    maxWidth: Math.max(DOCK_MIN_WIDTH, Math.min(DOCK_MAX_WIDTH, workspace.width * 0.48)),
    maxHeight: Math.max(DOCK_MIN_HEIGHT, Math.min(DOCK_MAX_HEIGHT, workspace.height * 0.45)),
  };
}

export function dropTargetAt(
  x: number,
  y: number,
  workspace: WorkspaceGeometry,
): DropTarget | null {
  const horizontalEdge = clamp(workspace.width * 0.16, 48, 96);
  const verticalEdge = clamp(workspace.height * 0.18, 40, 80);
  if (y <= workspace.top + verticalEdge) return 'bottom-above';
  if (y >= workspace.bottom - verticalEdge) return 'bottom-below';
  if (x <= workspace.left + horizontalEdge) return 'left';
  if (x >= workspace.right - horizontalEdge) return 'right';
  return null;
}

export function dropLabel(target: DropTarget): string {
  return DROP_LABELS[target];
}

export function dropIndicatorStyle(
  target: DropTarget,
  workspace: WorkspaceGeometry,
): CSSProperties {
  const inset = 8;
  switch (target) {
    case 'left':
      return {
        left: workspace.left + inset,
        top: workspace.top + inset,
        width: clamp(workspace.width * 0.3, 160, 280),
        height: workspace.height - inset * 2,
      };
    case 'right':
      return {
        left: workspace.right - inset - clamp(workspace.width * 0.3, 160, 280),
        top: workspace.top + inset,
        width: clamp(workspace.width * 0.3, 160, 280),
        height: workspace.height - inset * 2,
      };
    case 'bottom-above':
      return {
        left: workspace.left + inset,
        top: workspace.top + inset,
        width: workspace.width - inset * 2,
        height: clamp(workspace.height * 0.3, 120, 220),
      };
    case 'bottom-below':
      return {
        left: workspace.left + inset,
        top: workspace.bottom - inset - clamp(workspace.height * 0.3, 120, 220),
        width: workspace.width - inset * 2,
        height: clamp(workspace.height * 0.3, 120, 220),
      };
  }
}

export function resizeEdgeFor(toolSide: ShellSide, order: number): ResizeEdge {
  if (toolSide === 'left') return 'right';
  if (toolSide === 'right') return 'left';
  if (toolSide === 'bottom') return order > 0 ? 'bottom' : 'top';
  return 'corner';
}

export function isHorizontalResize(edge: ResizeEdge): boolean {
  return edge === 'left' || edge === 'right' || edge === 'corner';
}

export function resizePresentation(
  edge: ResizeEdge,
  tool: ShellToolState,
): {
  orientation: 'vertical' | 'horizontal';
  min: number;
  max: number;
  value: number;
} {
  const horizontal = isHorizontalResize(edge);
  return {
    orientation: horizontal ? 'vertical' : 'horizontal',
    min: horizontal ? DOCK_MIN_WIDTH : DOCK_MIN_HEIGHT,
    max: horizontal ? DOCK_MAX_WIDTH : DOCK_MAX_HEIGHT,
    value: horizontal ? tool.width : tool.height,
  };
}

export function createDragSession(input: {
  pointerId: number;
  clientX: number;
  clientY: number;
  panelRect: DockBounds;
  tool: ShellToolState;
  workspace: WorkspaceGeometry;
  screenX: number;
  screenY: number;
}): DragSession {
  const width = clamp(Math.round(input.panelRect.width), DOCK_MIN_WIDTH, DOCK_MAX_WIDTH);
  const height = clamp(Math.round(input.panelRect.height), DOCK_MIN_HEIGHT, DOCK_MAX_HEIGHT);
  const floatingRect = input.tool.side === 'floating' ? input.tool.rect : null;
  return {
    pointerId: input.pointerId,
    startX: input.clientX,
    startY: input.clientY,
    offsetX: input.clientX - input.panelRect.left,
    offsetY: input.clientY - input.panelRect.top,
    width,
    height,
    rect: {
      x: Math.round(floatingRect?.x ?? input.panelRect.left + input.screenX),
      y: Math.round(floatingRect?.y ?? input.panelRect.top + input.screenY),
      width,
      height,
    },
    target: null,
    moved: false,
    workspace: input.workspace,
  };
}

export function moveDragSession(
  session: DragSession,
  point: { clientX: number; clientY: number },
  screenX: number,
  screenY: number,
): DragSession {
  const x = clamp(
    point.clientX + screenX - session.offsetX,
    session.workspace.screenLeft + VIEWPORT_INSET,
    session.workspace.screenLeft + session.workspace.width - session.width - VIEWPORT_INSET,
  );
  const y = clamp(
    point.clientY + screenY - session.offsetY,
    session.workspace.screenTop + VIEWPORT_INSET,
    session.workspace.screenTop + session.workspace.height - session.height - VIEWPORT_INSET,
  );
  return {
    ...session,
    rect: {
      x: Math.round(x),
      y: Math.round(y),
      width: session.width,
      height: session.height,
    },
    target: dropTargetAt(point.clientX, point.clientY, session.workspace),
    moved:
      session.moved ||
      Math.hypot(point.clientX - session.startX, point.clientY - session.startY) >=
        DOCK_DRAG_THRESHOLD,
  };
}

export function createResizeSession(input: {
  pointerId: number;
  edge: ResizeEdge;
  clientX: number;
  clientY: number;
  panelRect: DockBounds;
  tool: ShellToolState;
  workspace: WorkspaceGeometry;
  screenX: number;
  screenY: number;
}): ResizeSession {
  const width = Math.round(input.panelRect.width);
  const height = Math.round(input.panelRect.height);
  return {
    pointerId: input.pointerId,
    edge: input.edge,
    startX: input.clientX,
    startY: input.clientY,
    width,
    height,
    rect: {
      x: Math.round(input.tool.rect?.x ?? input.panelRect.left + input.screenX),
      y: Math.round(input.tool.rect?.y ?? input.panelRect.top + input.screenY),
      width,
      height,
    },
    workspace: input.workspace,
  };
}

export function moveResizeSession(
  session: ResizeSession,
  dx: number,
  dy: number,
  floating: boolean,
): ResizeSession {
  let width = session.width;
  let height = session.height;
  switch (session.edge) {
    case 'left':
      width -= dx;
      break;
    case 'right':
      width += dx;
      break;
    case 'top':
      height -= dy;
      break;
    case 'bottom':
      height += dy;
      break;
    case 'corner':
      width += dx;
      height += dy;
      break;
  }
  const limits = resizeLimits(floating, session.workspace);
  width = Math.round(clamp(width, DOCK_MIN_WIDTH, limits.maxWidth));
  height = Math.round(clamp(height, DOCK_MIN_HEIGHT, limits.maxHeight));
  const x = clamp(
    session.rect.x,
    session.workspace.screenLeft + VIEWPORT_INSET,
    session.workspace.screenLeft + session.workspace.width - width - VIEWPORT_INSET,
  );
  const y = clamp(
    session.rect.y,
    session.workspace.screenTop + VIEWPORT_INSET,
    session.workspace.screenTop + session.workspace.height - height - VIEWPORT_INSET,
  );
  return {
    ...session,
    width,
    height,
    rect: { x: Math.round(x), y: Math.round(y), width, height },
  };
}

function resizeKeyFor(
  edge: ResizeEdge,
  key: string,
): 'width-' | 'width+' | 'height-' | 'height+' | null {
  if (key === 'ArrowLeft' && (edge === 'left' || edge === 'corner')) return 'width-';
  if (key === 'ArrowRight' && (edge === 'right' || edge === 'corner')) return 'width+';
  if (key === 'ArrowUp' && (edge === 'top' || edge === 'corner')) return 'height-';
  if (key === 'ArrowDown' && (edge === 'bottom' || edge === 'corner')) return 'height+';
  return null;
}

export function keyboardResizeApplies(tool: ShellToolState, key: string): boolean {
  return resizeKeyFor(resizeEdgeFor(tool.side, tool.order), key) !== null;
}

export function keyboardResize(input: {
  tool: ShellToolState;
  key: string;
  shiftKey: boolean;
  workspace: WorkspaceGeometry | null;
  panelRect: DockBounds | null;
  screenX: number;
  screenY: number;
}): ShellToolState | null {
  const edge = resizeEdgeFor(input.tool.side, input.tool.order);
  const direction = resizeKeyFor(edge, input.key);
  if (direction === null) return null;
  const step = input.shiftKey ? 40 : 16;
  let width = input.tool.width;
  let height = input.tool.height;
  if (direction === 'width-') width -= step;
  else if (direction === 'width+') width += step;
  else if (direction === 'height-') height -= step;
  else height += step;

  const floating = input.tool.side === 'floating';
  const limits = resizeLimits(floating, input.workspace);
  width = Math.round(clamp(width, DOCK_MIN_WIDTH, limits.maxWidth));
  height = Math.round(clamp(height, DOCK_MIN_HEIGHT, limits.maxHeight));
  let rect = input.tool.rect;
  if (floating) {
    const fallbackX = input.panelRect === null ? 0 : input.panelRect.left + input.screenX;
    const fallbackY = input.panelRect === null ? 0 : input.panelRect.top + input.screenY;
    const x = input.tool.rect?.x ?? fallbackX;
    const y = input.tool.rect?.y ?? fallbackY;
    rect =
      input.workspace === null
        ? { x, y, width, height }
        : {
            x: Math.round(
              clamp(
                x,
                input.workspace.screenLeft + VIEWPORT_INSET,
                input.workspace.screenLeft + input.workspace.width - width - VIEWPORT_INSET,
              ),
            ),
            y: Math.round(
              clamp(
                y,
                input.workspace.screenTop + VIEWPORT_INSET,
                input.workspace.screenTop + input.workspace.height - height - VIEWPORT_INSET,
              ),
            ),
            width,
            height,
          };
  }
  return { ...input.tool, width, height, rect };
}

export function dockPanelStyle(
  style: CSSProperties | undefined,
  id: DockToolId,
  tool: ShellToolState,
  drag: DragSession | null,
  resize: ResizeSession | null,
): CSSProperties {
  const panelStyle: CSSProperties = { ...style };
  const floating = drag !== null || tool.side === 'floating';
  if (floating) {
    const offset = 24 + FLOAT_OFFSET[id];
    const activeRect = drag?.rect ?? resize?.rect ?? tool.rect;
    panelStyle.position = 'absolute';
    panelStyle.left =
      activeRect === null ? `${offset}px` : `calc(${activeRect.x}px - var(--shell-screen-x, 0px))`;
    panelStyle.top =
      activeRect === null ? `${offset}px` : `calc(${activeRect.y}px - var(--shell-screen-y, 0px))`;
    panelStyle.width = `${activeRect?.width ?? tool.width}px`;
    panelStyle.height = `${activeRect?.height ?? tool.height}px`;
    panelStyle.maxWidth = 'calc(100% - 16px)';
    panelStyle.maxHeight = 'calc(100% - 16px)';
    panelStyle.zIndex = drag === null ? 40 : 100;
  } else if (resize !== null) {
    if (isHorizontalResize(resize.edge)) {
      panelStyle.width = `${resize.width}px`;
    }
    if (resize.edge === 'top' || resize.edge === 'bottom' || resize.edge === 'corner') {
      panelStyle.height = `${resize.height}px`;
    }
  }
  return panelStyle;
}
