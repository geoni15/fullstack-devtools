import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { MapInfoCard, MapInfoEditor, MapToolCommand } from '@bdt/protocol';
import { useMapTools } from '../state/map-tools-store';

interface CardProps {
  card: MapInfoCard;
  selected?: boolean;
  tip?: boolean;
  onCommand(command: MapToolCommand): void;
  onHover?(card: MapInfoCard, event: ReactPointerEvent): void;
  onLeave?(): void;
}

function MapCodeEditor({
  editor,
  onCommand,
}: {
  editor: MapInfoEditor;
  onCommand(command: MapToolCommand): void;
}) {
  const [value, setValue] = useState(editor.value);
  const focused = useRef(false);
  const element = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!focused.current || !editor.dirty) setValue(editor.value);
  }, [editor.path, editor.value, editor.dirty, editor.loading]);

  const status = editor.conflict
    ? editor.dirty ? 'Cambió en disco. Tienes cambios sin guardar.' : 'Cambió en disco'
    : editor.dirty ? 'Sin guardar' : editor.loading ? 'Cargando…' : 'Sin cambios pendientes';

  return (
    <div className="map-code-editor">
      <div className="map-code-actions">
        <span role="status">{status}</span>
        <button
          type="button"
          onClick={() => onCommand({ type: 'save-code', path: editor.path })}
          disabled={editor.loading || (!editor.dirty && !editor.conflict)}
        >
          Guardar
        </button>
        <button
          type="button"
          onClick={() => onCommand({ type: 'reload-code', path: editor.path })}
          disabled={editor.loading || editor.dirty}
        >
          Recargar
        </button>
        {editor.conflict ? (
          <button
            type="button"
            onClick={() => onCommand({ type: 'overwrite-code', path: editor.path })}
          >
            Guardar encima
          </button>
        ) : null}
      </div>
      <textarea
        ref={element}
        className="info-editor"
        data-code-path={editor.path}
        value={value}
        readOnly={editor.loading}
        spellCheck={false}
        aria-label={`Código de ${editor.path}`}
        onFocus={() => {
          focused.current = true;
        }}
        onBlur={() => {
          focused.current = false;
        }}
        onChange={(event) => {
          const next = event.target.value;
          setValue(next);
          onCommand({ type: 'input-code', path: editor.path, value: next });
        }}
      />
      {editor.loading ? <p className="map-panel-note">Cargando el archivo completo…</p> : null}
      {editor.error !== null ? (
        <p className="map-panel-error" role="alert">
          {editor.error}
        </p>
      ) : null}
    </div>
  );
}

export function MapInfoCardView({
  card,
  selected = false,
  tip = false,
  onCommand,
  onHover,
  onLeave,
}: CardProps) {
  return (
    <article
      className={`map-info-card tone-${card.tone}${selected ? ' is-selected' : ''}${tip ? ' is-tip' : ''}`}
      data-card-id={card.id}
      onPointerMove={onHover === undefined ? undefined : (event) => onHover(card, event)}
      onPointerLeave={onLeave}
    >
      <header className="map-info-head">
        <div>
          <span className="map-info-eyebrow">{card.eyebrow}</span>
          <h3>{card.title}</h3>
          {card.subtitle !== '' ? <p>{card.subtitle}</p> : null}
        </div>
        {card.status !== '' ? <strong className="map-info-status">{card.status}</strong> : null}
      </header>
      {card.chips.length > 0 ? (
        <div className="map-info-chips">
          {card.chips.map((chip) => (
            <span key={chip}>{chip}</span>
          ))}
        </div>
      ) : null}
      {card.rows.length > 0 ? (
        <dl className="map-info-rows">
          {card.rows.map((row) => (
            <div key={`${row.label}:${row.value}`}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {card.sections.map((section) => (
        <section className="map-info-section" key={section.id}>
          <button
            type="button"
            className="map-info-section-toggle"
            aria-expanded={section.expanded}
            onClick={() => {
              onCommand({ type: 'toggle-section', key: section.id });
              if (!section.expanded && section.editor !== undefined) {
                onCommand({ type: 'load-code', path: section.editor.path, revealLine: null });
              }
            }}
          >
            <span>{section.label}</span>
            <span aria-hidden="true">{section.expanded ? '−' : '+'}</span>
          </button>
          {section.expanded ? (
            section.editor === undefined ? (
              <pre className="map-info-text">{section.text}</pre>
            ) : (
              <MapCodeEditor editor={section.editor} onCommand={onCommand} />
            )
          ) : null}
        </section>
      ))}
      {card.location !== null ? (
        <button
          type="button"
          className="map-info-location"
          onClick={() => onCommand({ type: 'reveal-location', location: card.location! })}
        >
          {card.location.path}:{String(card.location.line)}
          {card.location.endLine === null ? '' : `–${String(card.location.endLine)}`}
        </button>
      ) : null}
      {card.action !== null ? (
        <button
          type="button"
          className="map-info-action"
          onClick={() => {
            const action = card.action!;
            if (action.kind === 'focus-node' && action.nodeId !== undefined)
              onCommand({ type: 'focus-node', nodeId: action.nodeId });
            else if (action.kind === 'highlight-node' && action.nodeId !== undefined)
              onCommand({ type: 'highlight-node', nodeId: action.nodeId });
            else if (action.kind === 'reveal-location' && action.location !== undefined)
              onCommand({ type: 'reveal-location', location: action.location });
            else if (action.path !== undefined) {
              if (action.kind === 'load-code')
                onCommand({ type: 'load-code', path: action.path, revealLine: null });
              if (action.kind === 'save-code') onCommand({ type: 'save-code', path: action.path });
              if (action.kind === 'reload-code')
                onCommand({ type: 'reload-code', path: action.path });
              if (action.kind === 'overwrite-code')
                onCommand({ type: 'overwrite-code', path: action.path });
            }
          }}
        >
          {card.action.kind === 'focus-node'
            ? 'Ver interacciones'
            : card.action.kind === 'highlight-node'
              ? 'Resaltar en la página'
              : 'Abrir ubicación'}
        </button>
      ) : null}
    </article>
  );
}

function useCardTip(cards: readonly MapInfoCard[]) {
  const [shift, setShift] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [position, setPosition] = useState({ x: 12, y: 12 });
  const ctrlSince = useRef<number | null>(null);
  const ctrlPending = useRef(false);
  const hovered = cards.find((card) => card.id === hoveredId) ?? null;

  useEffect(() => {
    if (hoveredId !== null && !cards.some((card) => card.id === hoveredId)) setHoveredId(null);
  }, [cards, hoveredId]);

  useEffect(() => {
    const down = (event: KeyboardEvent): void => {
      if (event.key === 'Control' && !event.repeat) {
        ctrlSince.current = performance.now();
        ctrlPending.current = true;
      } else if (ctrlPending.current) {
        ctrlPending.current = false;
      }
      if (event.key === 'Shift') setShift(true);
      if (event.key === 'Escape') {
        ctrlSince.current = null;
        ctrlPending.current = false;
        setFrozen(false);
        setHoveredId(null);
      }
    };
    const up = (event: KeyboardEvent): void => {
      if (event.key === 'Shift') setShift(false);
      if (event.key === 'Control') {
        if (
          ctrlPending.current &&
          ctrlSince.current !== null &&
          performance.now() - ctrlSince.current < 350 &&
          !event.ctrlKey
        ) {
          setFrozen((value) => !value);
        }
        ctrlSince.current = null;
        ctrlPending.current = false;
      }
    };
    const blur = (): void => {
      setShift(false);
      ctrlSince.current = null;
      ctrlPending.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);

  const hover = (card: MapInfoCard, event: ReactPointerEvent): void => {
    if (event.shiftKey) setShift(true);
    if (!shift && !frozen && !event.shiftKey) return;
    const bounds = event.currentTarget.closest('.map-tool-panel')?.getBoundingClientRect();
    setHoveredId(card.id);
    if (bounds !== null && bounds !== undefined) {
      setPosition({
        x: Math.min(event.clientX - bounds.left + 12, Math.max(12, bounds.width - 420)),
        y: Math.min(event.clientY - bounds.top + 12, Math.max(12, bounds.height - 260)),
      });
    }
  };

  return { shift, frozen, hovered, position, setFrozen, setHovered: setHoveredId, hover };
}

export function MapTracesPanel() {
  const { traces, tools, command } = useMapTools();
  const tip = useCardTip(traces);
  const visible = traces.slice(0, tools.traceShown);

  return (
    <section className="map-tool-panel map-traces-panel" aria-label="Interacciones del mapa">
      <header className="map-tool-panel-head">
        <strong>Eventos</strong>
        <span>{String(traces.length)}</span>
      </header>
      <div
        className="map-tool-panel-scroll"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (
            element.scrollTop + element.clientHeight >= element.scrollHeight - 80 &&
            tools.traceShown < traces.length
          ) {
            void command({
              type: 'set-trace-shown',
              count: Math.min(traces.length, tools.traceShown + 20),
            });
          }
        }}
      >
        {visible.length === 0 ? (
          <p className="map-panel-note">Interactúa con la página para ver los eventos registrados.</p>
        ) : (
          visible.map((card) => (
            <MapInfoCardView
              key={card.id}
              card={card}
              selected={tools.selectedNodeId === card.action?.nodeId}
              onCommand={(next) => void command(next)}
              onHover={tip.hover}
              onLeave={() => {
                if (!tip.frozen) tip.setHovered(null);
              }}
            />
          ))
        )}
        {tools.traceShown < traces.length ? (
          <p className="map-panel-note">Desplázate para ver más interacciones.</p>
        ) : null}
      </div>
      {tip.hovered !== null && (tip.shift || tip.frozen) ? (
        <div
          className={`map-card-tooltip${tip.frozen ? ' is-frozen' : ''}`}
          style={{ left: tip.position.x, top: tip.position.y }}
        >
          {tip.frozen ? (
            <button type="button" onClick={() => tip.setFrozen(false)}>
              bloquear
            </button>
          ) : null}
          <MapInfoCardView card={tip.hovered} tip onCommand={(next) => void command(next)} />
        </div>
      ) : null}
    </section>
  );
}

export function MapDetailPanel() {
  const { detail, tools, command } = useMapTools();
  const tip = useCardTip(detail);
  const dirty = Object.values(tools.codeBuffers).some((buffer) => buffer.dirty);

  useEffect(() => {
    const save = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (dirty) void command({ type: 'save-all-code' });
      }
    };
    window.addEventListener('keydown', save);
    return () => window.removeEventListener('keydown', save);
  }, [command, dirty]);

  return (
    <section className="map-tool-panel map-detail-panel" aria-label="Detalle del mapa">
      <header className="map-tool-panel-head">
        <strong>Detalle del mapa</strong>
        {dirty ? <span className="is-dirty">Sin guardar</span> : null}
      </header>
      <div className="map-tool-panel-scroll">
        {detail.length === 0 ? (
          <p className="map-panel-note">
            Selecciona un nodo o una interacción para ver los datos disponibles.
          </p>
        ) : (
          detail.map((card) => (
            <MapInfoCardView
              key={card.id}
              card={card}
              selected
              onCommand={(next) => void command(next)}
              onHover={tip.hover}
              onLeave={() => {
                if (!tip.frozen) tip.setHovered(null);
              }}
            />
          ))
        )}
      </div>
      {tip.hovered !== null && (tip.shift || tip.frozen) ? (
        <div
          className={`map-card-tooltip${tip.frozen ? ' is-frozen' : ''}`}
          style={{ left: tip.position.x, top: tip.position.y }}
        >
          {tip.frozen ? (
            <button type="button" onClick={() => tip.setFrozen(false)}>
              bloquear
            </button>
          ) : null}
          <MapInfoCardView card={tip.hovered} tip onCommand={(next) => void command(next)} />
        </div>
      ) : null}
    </section>
  );
}
