import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { ShellToolId, ShellToolState } from '@bdt/protocol';
import { readDockWorkspace, releaseDockPointerCapture } from '../components/dock-dom';
import {
  createResizeSession,
  keyboardResize,
  keyboardResizeApplies,
  moveResizeSession,
  type DockToolId,
  type ResizeEdge,
  type ResizeSession,
} from '../components/dock-geometry';

type UpdateTool = (id: ShellToolId, tool: ShellToolState) => Promise<void>;

interface DockResizeOptions {
  id: DockToolId;
  panelRef: RefObject<HTMLElement | null>;
  tool: ShellToolState;
  updateTool: UpdateTool;
}

interface DockResizeContext extends DockResizeOptions {
  sessionRef: RefObject<ResizeSession | null>;
  toolRef: RefObject<ShellToolState>;
  setSession(next: ResizeSession | null): void;
}

function startResize(
  context: DockResizeContext,
  event: ReactPointerEvent<HTMLDivElement>,
  edge: ResizeEdge,
): void {
  if (event.button !== 0 || context.tool.hidden || context.tool.detached) return;
  const panel = context.panelRef.current;
  const workspace = readDockWorkspace(panel);
  if (panel === null || workspace === null) return;
  event.preventDefault();
  event.stopPropagation();
  event.currentTarget.setPointerCapture(event.pointerId);
  const session = createResizeSession({
    pointerId: event.pointerId,
    edge,
    clientX: event.clientX,
    clientY: event.clientY,
    panelRect: panel.getBoundingClientRect(),
    tool: context.tool,
    workspace,
    screenX: window.screenX,
    screenY: window.screenY,
  });
  context.setSession(session);
}

function moveResize(context: DockResizeContext, event: ReactPointerEvent<HTMLDivElement>): void {
  const session = context.sessionRef.current;
  if (session === null || session.pointerId !== event.pointerId) return;
  context.setSession(
    moveResizeSession(
      session,
      event.clientX - session.startX,
      event.clientY - session.startY,
      context.toolRef.current.side === 'floating',
    ),
  );
}

function finishResize(context: DockResizeContext, event: ReactPointerEvent<HTMLDivElement>): void {
  const session = context.sessionRef.current;
  if (session === null || session.pointerId !== event.pointerId) return;
  context.setSession(null);
  releaseDockPointerCapture(event.currentTarget, event.pointerId);
  const current = context.toolRef.current;
  void context.updateTool(context.id, {
    ...current,
    width: session.width,
    height: session.height,
    rect: current.side === 'floating' ? session.rect : current.rect,
  });
}

function cancelResize(context: DockResizeContext, event: ReactPointerEvent<HTMLDivElement>): void {
  if (context.sessionRef.current?.pointerId !== event.pointerId) return;
  context.setSession(null);
  releaseDockPointerCapture(event.currentTarget, event.pointerId);
}

function resizeWithKeyboard(
  context: DockResizeContext,
  event: ReactKeyboardEvent<HTMLDivElement>,
): void {
  if (!keyboardResizeApplies(context.tool, event.key)) return;
  event.preventDefault();
  const panel = context.panelRef.current;
  const workspace = readDockWorkspace(panel);
  const panelRect =
    context.tool.side === 'floating' ? (panel?.getBoundingClientRect() ?? null) : null;
  const next = keyboardResize({
    tool: context.tool,
    key: event.key,
    shiftKey: event.shiftKey,
    workspace,
    panelRect,
    screenX: window.screenX,
    screenY: window.screenY,
  });
  if (next === null) return;
  void context.updateTool(context.id, next);
}

export function useDockResize(options: DockResizeOptions): {
  resize: ResizeSession | null;
  beginResize(event: ReactPointerEvent<HTMLDivElement>, edge: ResizeEdge): void;
  moveResize(event: ReactPointerEvent<HTMLDivElement>): void;
  finishResize(event: ReactPointerEvent<HTMLDivElement>): void;
  cancelResize(event: ReactPointerEvent<HTMLDivElement>): void;
  resizeWithKeyboard(event: ReactKeyboardEvent<HTMLDivElement>): void;
} {
  const sessionRef = useRef<ResizeSession | null>(null);
  const toolRef = useRef(options.tool);
  const [resize, setResize] = useState<ResizeSession | null>(null);
  toolRef.current = options.tool;

  const setSession = (next: ResizeSession | null): void => {
    sessionRef.current = next;
    setResize(next);
  };
  const context: DockResizeContext = { ...options, sessionRef, toolRef, setSession };
  return {
    resize,
    beginResize: (event, edge) => startResize(context, event, edge),
    moveResize: (event) => moveResize(context, event),
    finishResize: (event) => finishResize(context, event),
    cancelResize: (event) => cancelResize(context, event),
    resizeWithKeyboard: (event) => resizeWithKeyboard(context, event),
  };
}
