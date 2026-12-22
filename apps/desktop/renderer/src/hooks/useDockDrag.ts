import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { ShellToolId, ShellToolState } from '@bdt/protocol';
import { readDockWorkspace, releaseDockPointerCapture } from '../components/dock-dom';
import {
  createDragSession,
  moveDragSession,
  type DockToolId,
  type DragSession,
} from '../components/dock-geometry';

type UpdateTool = (id: ShellToolId, tool: ShellToolState) => Promise<void>;

interface DockDragOptions {
  id: DockToolId;
  panelRef: RefObject<HTMLElement | null>;
  tool: ShellToolState;
  updateTool: UpdateTool;
}

interface DockDragContext extends DockDragOptions {
  sessionRef: RefObject<DragSession | null>;
  toolRef: RefObject<ShellToolState>;
  setSession(next: DragSession | null): void;
}

function startDrag(context: DockDragContext, event: ReactPointerEvent<HTMLButtonElement>): void {
  if (event.button !== 0 || context.tool.hidden || context.tool.detached) return;
  const panel = context.panelRef.current;
  const workspace = readDockWorkspace(panel);
  if (panel === null || workspace === null) return;
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
  const session = createDragSession({
    pointerId: event.pointerId,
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

function moveDrag(context: DockDragContext, event: ReactPointerEvent<HTMLButtonElement>): void {
  const session = context.sessionRef.current;
  if (session === null || session.pointerId !== event.pointerId) return;
  context.setSession(
    moveDragSession(
      session,
      { clientX: event.clientX, clientY: event.clientY },
      window.screenX,
      window.screenY,
    ),
  );
}

function finishDrag(context: DockDragContext, event: ReactPointerEvent<HTMLButtonElement>): void {
  const session = context.sessionRef.current;
  if (session === null || session.pointerId !== event.pointerId) return;
  context.setSession(null);
  releaseDockPointerCapture(event.currentTarget, event.pointerId);
  if (!session.moved) return;
  const current = context.toolRef.current;
  if (session.target === null) {
    void context.updateTool(context.id, {
      ...current,
      side: 'floating',
      width: session.width,
      height: session.height,
      rect: session.rect,
      hidden: false,
      detached: false,
    });
    return;
  }
  const side = session.target === 'left' || session.target === 'right' ? session.target : 'bottom';
  void context.updateTool(context.id, {
    ...current,
    side,
    order: session.target === 'bottom-above' ? 1 : 0,
    width: session.width,
    height: session.height,
    rect: null,
    hidden: false,
    detached: false,
  });
}

function cancelDrag(context: DockDragContext, event: ReactPointerEvent<HTMLButtonElement>): void {
  if (context.sessionRef.current?.pointerId !== event.pointerId) return;
  context.setSession(null);
  releaseDockPointerCapture(event.currentTarget, event.pointerId);
}

export function useDockDrag(options: DockDragOptions): {
  drag: DragSession | null;
  beginDrag(event: ReactPointerEvent<HTMLButtonElement>): void;
  moveDrag(event: ReactPointerEvent<HTMLButtonElement>): void;
  finishDrag(event: ReactPointerEvent<HTMLButtonElement>): void;
  cancelDrag(event: ReactPointerEvent<HTMLButtonElement>): void;
} {
  const sessionRef = useRef<DragSession | null>(null);
  const toolRef = useRef(options.tool);
  const [drag, setDrag] = useState<DragSession | null>(null);
  toolRef.current = options.tool;

  const setSession = useCallback((next: DragSession | null): void => {
    sessionRef.current = next;
    setDrag(next);
  }, []);

  const dragging = drag !== null;
  useEffect(() => {
    if (!dragging) return;
    const cancel = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setSession(null);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [dragging, setSession]);

  const context: DockDragContext = { ...options, sessionRef, toolRef, setSession };
  return {
    drag,
    beginDrag: (event) => startDrag(context, event),
    moveDrag: (event) => moveDrag(context, event),
    finishDrag: (event) => finishDrag(context, event),
    cancelDrag: (event) => cancelDrag(context, event),
  };
}
