import { memo, useMemo, useState } from 'react';
import { formatClock } from '@bdt/protocol';
import type { ConsoleEntry, ConsoleLevel, ConsoleSource } from '@bdt/protocol';
import { useBrowser } from '../state/browser-store';
import { useStickToBottom } from '../hooks/useStickToBottom';
import { CodeLink } from './CodeLink';
import { FilterTabs } from './FilterTabs';

type Filter = 'all' | ConsoleSource;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Todo' },
  { id: 'frontend', label: 'Frontend' },
  { id: 'backend', label: 'Backend' },
];

const SOURCE_LABEL: Record<ConsoleSource, string> = {
  frontend: 'FRONTEND',
  backend: 'BACKEND',
};

const LEVEL_LABEL: Record<ConsoleLevel, string> = {
  log: 'LOG',
  info: 'INFO',
  debug: 'DEBUG',
  warn: 'WARN',
  error: 'ERROR',
  exception: 'EXC',
};

const PROBLEM_LEVELS: ReadonlySet<ConsoleLevel> = new Set(['warn', 'error', 'exception']);

function isProblem(entry: ConsoleEntry): boolean {
  return PROBLEM_LEVELS.has(entry.level);
}

function locationLabel(entry: ConsoleEntry): string {
  const target = entry.file ?? entry.url;
  if (target === null) return '';
  let text = target;
  if (/^https?:/i.test(target)) {
    try {
      const url = new URL(target);
      text = url.pathname === '' ? url.host : url.pathname;
    } catch {
      text = target;
    }
  }
  if (entry.line !== null) text += `:${String(entry.line)}`;
  if (entry.column !== null) text += `:${String(entry.column)}`;
  return text;
}

function revealTarget(entry: ConsoleEntry): string | null {
  if (entry.file !== null) return entry.file;
  if (
    entry.url !== null &&
    /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::|\/)/i.test(entry.url)
  ) {
    return entry.url;
  }
  return null;
}

const ConsoleRow = memo(function ConsoleRow({ entry }: { entry: ConsoleEntry }) {
  const where = locationLabel(entry);
  return (
    <div
      className={`console-row level-${entry.level}`}
      data-source={entry.source}
      data-level={entry.level}
      data-testid="console-row"
    >
      <span className="console-time">{formatClock(entry.at, 'milliseconds')}</span>
      <span className={`console-level level-${entry.level}`}>{LEVEL_LABEL[entry.level]}</span>
      <span className={`console-source source-${entry.source}`}>{SOURCE_LABEL[entry.source]}</span>
      <span className="console-text mono">{entry.text}</span>
      <CodeLink
        file={revealTarget(entry)}
        line={entry.line}
        label={where}
        className="console-where mono"
        title={where}
      />
    </div>
  );
});

export function ConsolePanel() {
  const { state } = useBrowser();
  const entries = state.consoleEntries;
  const connected = state.state?.connected ?? false;
  const [filter, setFilter] = useState<Filter>('all');
  const [problemsOnly, setProblemsOnly] = useState(false);

  const problems = useMemo(() => entries.filter(isProblem).length, [entries]);
  const counts = useMemo<Record<Filter, number>>(
    () => ({
      all: entries.length,
      frontend: entries.filter((entry) => entry.source === 'frontend').length,
      backend: entries.filter((entry) => entry.source === 'backend').length,
    }),
    [entries],
  );

  const visible = useMemo(
    () =>
      entries.filter(
        (entry) =>
          (filter === 'all' || entry.source === filter) && (!problemsOnly || isProblem(entry)),
      ),
    [entries, filter, problemsOnly],
  );

  const { listRef, handleScroll } = useStickToBottom(visible.length);

  return (
    <div className="console-panel" data-testid="console-panel">
      <div className="activity-bar">
        <FilterTabs
          ariaLabel="Filtrar consola por origen"
          className="activity-filters"
          tabClassName="activity-filter"
          countClassName="activity-count"
          testIdPrefix="console-filter-"
          options={FILTERS}
          value={filter}
          counts={counts}
          onChange={setFilter}
        >
          <button
            type="button"
            aria-pressed={problemsOnly}
            className={`activity-filter${problemsOnly ? ' is-active' : ''}`}
            onClick={() => setProblemsOnly((current) => !current)}
            data-testid="console-filter-problems"
          >
            Solo problemas
            <span className="activity-count">{problems}</span>
          </button>
        </FilterTabs>
        <span className="activity-meta">
          {connected
            ? `${String(entries.length)} ${entries.length === 1 ? 'entrada' : 'entradas'}`
            : 'Sin sesión'}
        </span>
      </div>

      <div className="console-list" ref={listRef} onScroll={handleScroll}>
        {!connected ? (
          <p className="empty-text">
            Conecta una aplicación para ver los mensajes del navegador y del backend.
          </p>
        ) : visible.length === 0 ? (
          <p className="empty-text">
            {entries.length === 0
              ? 'Aún no hay mensajes. Interactúa con la página o revisa la salida de los procesos.'
              : 'No hay mensajes con este filtro.'}
          </p>
        ) : (
          <div className="console-rows" role="log" aria-label="Consola de la aplicación">
            {visible.map((entry) => (
              <ConsoleRow key={entry.id} entry={entry} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
