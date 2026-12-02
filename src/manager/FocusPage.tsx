import { CheckCircle2, CircleSlash, Timer, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDuration, summarize } from '../shared/focus';
import { call } from '../shared/rpc';
import type { Store } from '../shared/types';
import { Empty, plural } from '../ui/components';
import { FocusPanel } from '../ui/FocusPanel';
import { useNow } from '../ui/hooks';
import { ConfirmDialog } from './Workspaces';

const PAGE = 30;

export function FocusPage({ store }: { store: Store }) {
  // A live clock, so "today" rolls over at midnight while the page stays open.
  const now = useNow(true);
  const summary = useMemo(() => summarize(store.history, now), [store.history, now]);
  const [limit, setLimit] = useState(PAGE);
  const [clearing, setClearing] = useState(false);
  const peak = Math.max(...summary.days.map((d) => d.focusedMs), 1);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Focus</h1>
          <p>Time-boxed sessions for one task at a time.</p>
        </div>
      </header>

      <div className="two-col">
        <section className="card card-pad" style={{ paddingTop: 24, paddingBottom: 24 }} aria-label="Timer">
          <FocusPanel session={store.session} settings={store.settings} size={212} />
        </section>

        <div className="stack" style={{ gap: 16 }}>
          <div className="stats">
            <div className="card stat">
              <div className="stat-value">{formatDuration(summary.todayMs)}</div>
              <div className="stat-label">Focused today</div>
            </div>
            <div className="card stat">
              <div className="stat-value">{formatDuration(summary.weekMs)}</div>
              <div className="stat-label">Past 7 days</div>
            </div>
            <div className="card stat">
              <div className="stat-value">{summary.weekSessions}</div>
              <div className="stat-label">Sessions</div>
            </div>
            <div className="card stat">
              <div className="stat-value">{summary.completedRate === null ? '–' : `${Math.round(summary.completedRate * 100)}%`}</div>
              <div className="stat-label">Finished in full</div>
            </div>
          </div>

          <section className="card card-pad" aria-label="Focused time over the last 7 days">
            <h2 className="section-title" style={{ marginBottom: 14 }}>Last 7 days</h2>
            <div className="bars" role="img" aria-label={summary.days.map((d) => `${new Date(d.day).toLocaleDateString(undefined, { weekday: 'long' })}: ${formatDuration(d.focusedMs)}`).join(', ')}>
              {summary.days.map((d) => (
                <div className="bar-col" key={d.day} title={`${new Date(d.day).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}: ${formatDuration(d.focusedMs)} in ${plural(d.sessions, 'session')}`}>
                  <span className="small muted tabular">{d.focusedMs ? formatDuration(d.focusedMs) : ''}</span>
                  <div className={`bar${d.focusedMs ? '' : ' zero'}`} style={{ height: `${Math.max(2, (d.focusedMs / peak) * 100)}%` }} />
                  <span className="small faint">{new Date(d.day).toLocaleDateString(undefined, { weekday: 'short' })}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <section style={{ marginTop: 28 }}>
        <div className="hstack" style={{ marginBottom: 8 }}>
          <h2 style={{ fontSize: 16 }}>History</h2>
          <span className="muted small">{store.history.length ? plural(store.history.length, 'session') : ''}</span>
          <span className="spacer" />
          {store.history.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setClearing(true)}>
              Clear history
            </button>
          )}
        </div>
        <div className="card" style={{ padding: 8 }}>
          {store.history.length === 0 ? (
            <Empty icon={<Timer size={22} aria-hidden="true" />} title="No sessions yet">
              <p>Finished sessions appear here with how long you actually focused.</p>
            </Empty>
          ) : (
            <div className="list">
              {store.history.slice(0, limit).map((h) => (
                <div className="row" key={h.id}>
                  {h.completed ? (
                    <CheckCircle2 size={16} aria-hidden="true" style={{ color: 'var(--success)' }} />
                  ) : (
                    <CircleSlash size={16} aria-hidden="true" className="faint" />
                  )}
                  <div className="row-main">
                    <div className="row-title truncate">{h.label || 'Focus session'}</div>
                    <div className="row-sub">
                      {new Date(h.startedAt).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      {' · '}
                      {h.completed ? 'Completed' : `Ended early, planned ${formatDuration(h.plannedMs)}`}
                    </div>
                  </div>
                  <strong className="tabular">{formatDuration(h.focusedMs)}</strong>
                  <button type="button" className="icon-btn danger reveal" aria-label="Delete this session" title="Delete this session" onClick={() => void call('history.delete', { id: h.id })}>
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
              {store.history.length > limit && (
                <button type="button" className="btn btn-ghost btn-sm" style={{ margin: 6 }} onClick={() => setLimit(limit + PAGE)}>
                  Show older sessions
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        title="Clear focus history?"
        body={`This permanently deletes ${plural(store.history.length, 'session record')}. It can’t be undone.`}
        confirmLabel="Clear history"
        danger
        onConfirm={() => call('history.clear', {})}
      />
    </div>
  );
}
