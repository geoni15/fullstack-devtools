import { memo, useMemo, useState } from 'react';
import { formatClock } from '@bdt/protocol';
import type { ActivityCategory, ActivityEvent } from '@bdt/protocol';
import { useBrowser } from '../state/browser-store';
import { useStickToBottom } from '../hooks/useStickToBottom';
import { CodeLink } from './CodeLink';
import { FilterTabs } from './FilterTabs';

type Filter = 'all' | ActivityCategory;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todo' },
  { id: 'request', label: 'Peticiones' },
  { id: 'frontend', label: 'Frontend' },
  { id: 'backend', label: 'Backend' },
  { id: 'sql', label: 'SQL' },
  { id: 'json', label: 'JSON' },
];

const CATEGORY_LABEL: Record<ActivityCategory, string> = {
  request: 'PETICIÓN',
  frontend: 'FRONTEND',
  backend: 'BACKEND',
  sql: 'SQL',
  json: 'JSON',
};

function locationLabel(event: ActivityEvent): string {
  if (event.file === null) return '';
  return event.line !== null && event.line > 0 ? `${event.file}:${String(event.line)}` : event.file;
}

const ActivityRow = memo(function ActivityRow({ event }: { event: ActivityEvent }) {
  const where = locationLabel(event);
  return (
    <div
      className={`activity-row tone-${event.tone}`}
      data-category={event.category}
      data-testid="activity-row"
    >
      <span className="activity-time">{formatClock(event.at, 'milliseconds')}</span>
      <span className={`activity-tag tag-${event.category}`}>{CATEGORY_LABEL[event.category]}</span>
      <span className="activity-main">
        <span className="activity-title">{event.title}</span>
        {event.detail !== null ? (
          <span className="activity-detail mono" title={event.detail}>
            {event.detail}
          </span>
        ) : null}
      </span>
      <CodeLink file={event.file} line={event.line} label={where} className="activity-where mono" />
    </div>
  );
});

export function ActivityLog() {
  const { state } = useBrowser();
  const activities = state.activities;
  const connected = state.state?.connected ?? false;
  const [filter, setFilter] = useState<Filter>('all');

  const counts = useMemo<Record<Filter, number>>(
    () => ({
      all: activities.length,
      request: activities.filter((event) => event.category === 'request').length,
      frontend: activities.filter((event) => event.category === 'frontend').length,
      backend: activities.filter((event) => event.category === 'backend').length,
      sql: activities.filter((event) => event.category === 'sql').length,
      json: activities.filter((event) => event.category === 'json').length,
    }),
    [activities],
  );

  const visible = useMemo(
    () => (filter === 'all' ? activities : activities.filter((event) => event.category === filter)),
    [activities, filter],
  );

  const { listRef, handleScroll } = useStickToBottom(visible.length);

  return (
    <div className="activity-log" data-testid="activity-log">
      <div className="activity-bar">
        <FilterTabs
          ariaLabel="Filtrar actividad"
          className="activity-filters"
          tabClassName="activity-filter"
          countClassName="activity-count"
          testIdPrefix="activity-filter-"
          options={FILTERS}
          value={filter}
          counts={counts}
          onChange={setFilter}
        />
        <span className="activity-meta">
          {connected ? 'En directo' : 'Sin sesión'}
        </span>
      </div>

      <div className="activity-list" ref={listRef} onScroll={handleScroll}>
        {!connected ? (
          <p className="empty-text">
            Conecta una aplicación para registrar sus eventos y peticiones.
          </p>
        ) : visible.length === 0 ? (
          <p className="empty-text">
            {activities.length === 0
              ? 'Interactúa con la página para registrar el primer evento.'
              : 'No hay eventos con este filtro.'}
          </p>
        ) : (
          <div className="activity-rows" role="log" aria-label="Actividad de la página">
            {visible.map((event) => (
              <ActivityRow key={event.id} event={event} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
