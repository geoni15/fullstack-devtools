import { Icon } from './Icon';
import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useDockDrag } from '../hooks/useDockDrag';
import { useDockResize } from '../hooks/useDockResize';
import { useShell } from '../state/shell-store';
import {
  dockPanelStyle,
  dropIndicatorStyle,
  dropLabel,
  resizeEdgeFor,
  resizePresentation,
  type DockSide,
  type DockToolId,
} from './dock-geometry';

export interface DockPanelProps {
  id: DockToolId;
  title: string;
  children: ReactNode;
  initialSide: DockSide;
  style?: CSSProperties;
}

export function DockPanel({ id, title, children, initialSide, style }: DockPanelProps) {
  const { state, updateTool, detach, attach } = useShell();
  const tool = state.tools[id];
  const panelRef = useRef<HTMLElement | null>(null);
  const { drag, beginDrag, moveDrag, finishDrag, cancelDrag } = useDockDrag({
    id,
    panelRef,
    tool,
    updateTool,
  });
  const { resize, beginResize, moveResize, finishResize, cancelResize, resizeWithKeyboard } =
    useDockResize({ id, panelRef, tool, updateTool });

  if (tool.detached) return null;

  const floating = drag !== null || tool.side === 'floating';
  const panelStyle = dockPanelStyle(style, id, tool, drag, resize);
  const edge = resizeEdgeFor(tool.side, tool.order);
  const resizeAria = resizePresentation(edge, tool);

  return (
    <aside
      ref={panelRef}
      className={`panel dock-panel${drag === null ? '' : ' is-dragging'}${
        resize === null ? '' : ' is-resizing'
      }`}
      style={panelStyle}
      hidden={tool.hidden}
      data-tool-id={id}
      data-side={floating ? 'floating' : tool.side}
      data-drop-target={drag?.target ?? undefined}
      data-testid={`dock-${id}`}
      aria-label={title}
    >
      <div className="dock-head">
        <button
          type="button"
          className="dock-drag-handle"
          data-tool-drag={id}
          aria-label={`Mover ${title}`}
          title="Arrastra al centro para dejar el panel flotante"
          onPointerDown={beginDrag}
          onPointerMove={moveDrag}
          onPointerUp={finishDrag}
          onPointerCancel={cancelDrag}
          onLostPointerCapture={cancelDrag}
        >
          <Icon name="grip" />
        </button>
        <span className="dock-title">{title}</span>
        <div className="dock-actions">
          <button
            type="button"
            className="dock-action"
            onClick={() => void updateTool(id, { ...tool, hidden: true })}
            title={`Ocultar ${title}`}
          >
            <Icon name="close" />
          </button>
          {floating ? (
            <button
              type="button"
              className="dock-action"
              onClick={() =>
                void updateTool(id, {
                  ...tool,
                  side: initialSide,
                  rect: null,
                  hidden: false,
                  detached: false,
                })
              }
              title={`Reacoplar ${title} en su lado inicial`}
            >
              <Icon name="dock" />
            </button>
          ) : null}
          <button
            type="button"
            className="dock-action"
            onClick={() => void (tool.detached ? attach(id) : detach(id))}
            title={`${tool.detached ? 'Reacoplar' : 'Desprender'} ${title}`}
          >
            <Icon name={tool.detached ? 'dock' : 'popout'} />
          </button>
        </div>
      </div>

      <div className="dock-content">{children}</div>

      {drag === null ? (
        <div
          className={`dock-resizer dock-resizer-${edge}`}
          role="separator"
          tabIndex={0}
          aria-label={`Redimensionar ${title}`}
          aria-orientation={resizeAria.orientation}
          aria-valuemin={resizeAria.min}
          aria-valuemax={resizeAria.max}
          aria-valuenow={resizeAria.value}
          data-tool-resize={id}
          onPointerDown={(event) => beginResize(event, edge)}
          onPointerMove={moveResize}
          onPointerUp={finishResize}
          onPointerCancel={cancelResize}
          onLostPointerCapture={cancelResize}
          onKeyDown={resizeWithKeyboard}
        />
      ) : null}

      {drag?.target !== null && drag !== null ? (
        <div
          className={`dock-drop-indicator dock-drop-${drag.target}`}
          style={dropIndicatorStyle(drag.target, drag.workspace)}
          aria-hidden="true"
        >
          {dropLabel(drag.target)}
        </div>
      ) : null}
    </aside>
  );
}
