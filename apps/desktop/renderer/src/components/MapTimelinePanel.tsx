import { useMemo, useState } from 'react';
import {
  formatClock,
  normalizeSearchText,
  requestStatusView,
  type FlowInteractionEvent,
  type FlowInteractionOccurrence,
  type FlowRequestDetail,
} from '@bdt/protocol';
import { useMapTools } from '../state/map-tools-store';
import { RequestDetail } from './Timeline';

const EVENT_LABELS: Record<FlowInteractionEvent, string> = {
  click: 'Clic',
  dblclick: 'Doble clic',
  contextmenu: 'Menú contextual',
  submit: 'Envío',
  input: 'Entrada',
  change: 'Cambio',
  focus: 'Enfoque',
  blur: 'Pérdida de enfoque',
  keydown: 'Tecla',
  hover: 'Puntero',
  scroll: 'Desplazamiento',
};

interface TimelineItem {
  id: string;
  at: number;
  kind: 'request' | 'interaction';
  request: FlowRequestDetail | null;
  interaction: FlowInteractionOccurrence | null;
}

function formatDuration(durationMs: number | null): string {
  if (durationMs === null) return '—';
  return durationMs < 1000 ? `${String(Math.round(durationMs))} ms` : `${(durationMs / 1000).toFixed(2)} s`;
}

function matches(item: TimelineItem, nodeTitle: string, query: string): boolean {
  if (query === '') return true;
  if (item.request !== null) {
    const status = requestStatusView({
      statusCode: item.request.statusCode,
      outcome: item.request.outcome,
      error: item.request.error,
    });
    return [
      item.request.method,
      item.request.path,
      item.request.host,
      item.request.url,
      item.request.resourceType,
      status.search,
      nodeTitle,
    ].some((part) => normalizeSearchText(part).includes(query));
  }
  const interaction = item.interaction;
  if (interaction === null) return false;
  return [EVENT_LABELS[interaction.event], interaction.key, nodeTitle].some((part) =>
    normalizeSearchText(part).includes(query),
  );
}

export function MapTimelinePanel() {
  const { map, requests, tools, command } = useMapTools();
  const [onlyRequests, setOnlyRequests] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const snapshot = map.snapshot;
  const nodeTitles = useMemo(
    () => new Map((snapshot?.nodes ?? []).map((node) => [node.id, node.title])),
    [snapshot],
  );
  const items = useMemo<TimelineItem[]>(() => {
    const requestItems = requests.requests.map((request) => ({
      id: `request:${request.id}`,
      at: request.wallStartedAt,
      kind: 'request' as const,
      request,
      interaction: null,
    }));
    const interactionItems = (snapshot?.interactions ?? []).map((interaction) => ({
      id: interaction.id,
      at: interaction.at,
      kind: 'interaction' as const,
      request: null,
      interaction,
    }));
    return [...requestItems, ...interactionItems].sort((left, right) => left.at - right.at);
  }, [requests, snapshot]);
  const normalizedQuery = normalizeSearchText(query.trim());
  const visible = items.filter(
    (item) =>
      (!onlyRequests || item.kind === 'request') &&
      matches(item, nodeTitles.get(item.request === null ? item.interaction?.nodeId ?? '' : `request:${item.request.id}`) ?? '', normalizedQuery),
  );

  const open = (item: TimelineItem): void => {
    if (item.request !== null) {
      setExpanded((current) => (current === item.id ? null : item.id));
      const nodeId = `request:${item.request.id}`;
      if (nodeTitles.has(nodeId)) void command({ type: 'focus-node', nodeId });
      return;
    }
    if (item.interaction !== null) {
      void command({ type: 'focus-node', nodeId: item.interaction.nodeId });
    }
  };

  return (
    <section className="timeline map-timeline" aria-label="Cronología del mapa">
      <div className="timeline-bar map-timeline-bar">
        <button
          type="button"
          className={`timeline-filter${onlyRequests ? ' is-active' : ''}`}
          aria-pressed={onlyRequests}
          onClick={() => setOnlyRequests((current) => !current)}
        >
          Solo peticiones
          <span className="filter-count">{String(requests.requests.length)}</span>
        </button>
        <span className="map-timeline-total">
          {visible.length < items.length ? `${String(visible.length)} de ` : ''}
          {items.length} {items.length === 1 ? 'evento' : 'eventos'}
        </span>
        <input
          type="search"
          className="timeline-search"
          placeholder="Buscar en la cronología…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Buscar en la cronología"
        />
      </div>
      <div className="timeline-list map-timeline-list">
        {visible.length === 0 ? (
          <p className="empty-text">{items.length === 0 ? 'Aún no hay peticiones ni interacciones.' : 'No hay eventos con este filtro.'}</p>
        ) : (
          <div className="map-timeline-table" role="table" aria-label="Peticiones e interacciones">
            <div className="map-timeline-head" role="row">
              <span role="columnheader">Hora</span>
              <span role="columnheader">Tipo</span>
              <span role="columnheader">Evento</span>
              <span role="columnheader">Elemento o ruta</span>
              <span role="columnheader">Estado</span>
              <span role="columnheader">Duración</span>
            </div>
            {visible.map((item) => {
              const request = item.request;
              const interaction = item.interaction;
              const nodeId = request === null ? interaction?.nodeId ?? '' : `request:${request.id}`;
              const title = request?.path ?? nodeTitles.get(nodeId) ?? interaction?.key ?? '';
              const status = request === null
                ? null
                : requestStatusView({
                    statusCode: request.statusCode,
                    outcome: request.outcome,
                    error: request.error,
                  });
              const selected = tools.selectedNodeId === nodeId || expanded === item.id;
              return (
                <div className="map-timeline-entry" key={item.id}>
                  <button
                    type="button"
                    role="row"
                    className={`map-timeline-row${selected ? ' is-selected' : ''}`}
                    onClick={() => open(item)}
                    aria-expanded={request === null ? undefined : expanded === item.id}
                  >
                    <span className="mono" role="cell">{formatClock(item.at, 'milliseconds')}</span>
                    <span role="cell"><span className={`map-timeline-kind is-${item.kind}`}>{item.kind === 'request' ? 'Petición' : 'Interacción'}</span></span>
                    <span role="cell" className={request === null ? undefined : `method method-${request.method.toLowerCase()}`}>{request === null ? EVENT_LABELS[interaction?.event ?? 'click'] : request.method}</span>
                    <span className="map-timeline-name" role="cell" title={title}>{title}</span>
                    <span role="cell" className={status === null ? undefined : `request-status is-${status.tone}`}>{status?.label ?? 'RUNTIME'}</span>
                    <span role="cell">{formatDuration(request?.durationMs ?? null)}</span>
                  </button>
                  {request !== null && expanded === item.id ? (
                    <>
                      {snapshot !== null && !nodeTitles.has(nodeId) ? (
                        <p className="map-panel-note">Esta petición no tiene nodo en el mapa actual.</p>
                      ) : null}
                      <RequestDetail request={request} />
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <p className="map-timeline-note">Dos eventos pueden coincidir en el tiempo sin estar relacionados. Consulta la asociación en el mapa.</p>
    </section>
  );
}
