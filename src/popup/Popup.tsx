import { ArrowRight, Check, FolderOpen, Layers, Maximize2, Pause, Play, Sparkles, Timer } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatClock, formatDuration, remainingMs, summarize } from '../shared/focus';
import { call } from '../shared/rpc';
import type { SaveScope, Store, Workspace } from '../shared/types';
import { allTabs, countGroups, countTabs, isSavableUrl, siteLabel, suggestName, tabUrl } from '../shared/workspace';
import { activateTab, openManager } from '../ui/browser';
import { Empty, Favicon, FaviconStack, Logo, plural, RestoreBanner, SearchInput, Segmented, timeAgo } from '../ui/components';
import { FocusPanel } from '../ui/FocusPanel';
import { useAction, useLiveTabs, useNow, useStore, useTheme } from '../ui/hooks';
import type { LiveTabs } from '../ui/hooks';
import { TabsView } from './TabsView';

type View = 'home' | 'tabs' | 'focus';

export function Popup() {
  const store = useStore();
  const live = useLiveTabs();
  const [view, setView] = useState<View>('home');
  useTheme(store?.settings.theme);
  const session = store?.session ?? null;
  const now = useNow(!!session && !session.pausedAt);

  return (
    <div className="popup-shell">
      <header className="popup-head">
        <div className="brand">
          <Logo />
          SmartFlow
        </div>
        <span className="spacer" />
        {session && (
          <button type="button" className="pill tabular" onClick={() => setView('focus')} title="Focus session">
            {session.pausedAt ? <Pause size={12} aria-hidden="true" /> : <Timer size={12} aria-hidden="true" />}
            {formatClock(remainingMs(session, now))}
          </button>
        )}
        <button
          type="button"
          className="icon-btn"
          title="Ask Flow"
          aria-label="Ask Flow"
          onClick={() => {
            // Opening the side panel must happen inside the click, before the popup closes.
            if (live) void chrome.sidePanel.open({ windowId: live.windowId }).then(() => window.close());
          }}
        >
          <Sparkles size={15} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" title="Open the full manager" aria-label="Open the full manager" onClick={() => void openManager().then(() => window.close())}>
          <Maximize2 size={15} aria-hidden="true" />
        </button>
      </header>
      <nav className="popup-nav" aria-label="Views">
        <Segmented<View>
          label="View"
          block
          value={view}
          onChange={setView}
          options={[
            { value: 'home', label: 'Home' },
            { value: 'tabs', label: live ? `Tabs · ${live.tabs.length}` : 'Tabs' },
            { value: 'focus', label: 'Focus' },
          ]}
        />
      </nav>
      {!store || !live ? (
        <div className="popup-body" role="status" aria-label="Loading" />
      ) : view === 'home' ? (
        <HomeView store={store} live={live} onFocus={() => setView('focus')} />
      ) : view === 'tabs' ? (
        <TabsView live={live} />
      ) : (
        <FocusView store={store} />
      )}
    </div>
  );
}

function FocusView({ store }: { store: Store }) {
  const summary = useMemo(() => summarize(store.history, Date.now()), [store.history]);
  return (
    <>
      <div className="popup-body" style={{ paddingTop: 14 }}>
        <FocusPanel session={store.session} settings={store.settings} size={188} />
      </div>
      <footer className="popup-foot small muted">
        <span>
          Today: <strong style={{ color: 'var(--text)' }}>{formatDuration(summary.todayMs)}</strong> · {plural(summary.todaySessions, 'session')}
        </span>
        <span className="spacer" />
        <button type="button" className="link-btn small" onClick={() => void openManager('/focus').then(() => window.close())}>
          History
        </button>
      </footer>
    </>
  );
}

function HomeView({ store, live, onFocus }: { store: Store; live: LiveTabs; onFocus: () => void }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  return (
    <>
      <div className="popup-body">
        <SearchInput
          autoFocus
          placeholder="Search open tabs and workspaces"
          aria-label="Search open tabs and workspaces"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {q ? (
          <SearchResults q={q} store={store} live={live} />
        ) : (
          <>
            <RestoreBanner />
            <SaveCard live={live} />
            <RecentWorkspaces store={store} live={live} />
            <FocusStrip store={store} onOpen={onFocus} />
          </>
        )}
      </div>
      <footer className="popup-foot small muted">
        <span>Stored on this device</span>
        <span className="spacer" />
        <button type="button" className="link-btn small hstack" style={{ gap: 4 }} onClick={() => void openManager().then(() => window.close())}>
          Manage workspaces
          <ArrowRight size={13} aria-hidden="true" />
        </button>
      </footer>
    </>
  );
}

function SaveCard({ live }: { live: LiveTabs }) {
  const [scope, setScope] = useState<SaveScope>('window');
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<Workspace | null>(null);
  const edited = useRef(false);

  const inScope = useMemo(
    () => live.tabs.filter((t) => (scope === 'all' || t.windowId === live.windowId) && isSavableUrl(tabUrl(t))),
    [live, scope],
  );
  const groupCount = new Set(inScope.map((t) => t.groupId).filter((id) => id >= 0)).size;
  const windowCount = new Set(live.tabs.map((t) => t.windowId)).size;
  const suggestion = useMemo(() => suggestName(inScope, live.groups), [inScope, live.groups]);
  useEffect(() => {
    if (!edited.current && !saved) setName(suggestion);
  }, [suggestion, saved]);

  const save = useAction(async () => {
    const workspace = await call('workspace.save', { name, scope, windowId: live.windowId });
    setSaved(workspace);
    edited.current = false;
  });

  return (
    <section className="save-card stack" style={{ gap: 10 }} aria-label="Save a workspace">
      <div className="hstack">
        <Layers size={15} aria-hidden="true" style={{ color: 'var(--accent)' }} />
        <strong>{scope === 'all' ? 'All windows' : 'This window'}</strong>
        <span className="muted small">
          {plural(inScope.length, 'tab')}
          {groupCount > 0 && ` · ${plural(groupCount, 'group')}`}
        </span>
        <span className="spacer" />
        {windowCount > 1 && (
          <button type="button" className="link-btn small" onClick={() => setScope(scope === 'all' ? 'window' : 'all')}>
            {scope === 'all' ? 'Just this window' : `All ${windowCount} windows`}
          </button>
        )}
      </div>
      {inScope.length === 0 ? (
        <p className="small muted">There are no web pages here to save. Browser pages such as chrome:// can’t be saved.</p>
      ) : (
        <form
          className="hstack"
          onSubmit={(e) => {
            e.preventDefault();
            void save.run();
          }}
        >
          <input
            className="input"
            placeholder="Name this workspace"
            aria-label="Workspace name"
            maxLength={80}
            value={name}
            onFocus={(e) => e.target.select()}
            onChange={(e) => {
              edited.current = true;
              setSaved(null);
              setName(e.target.value);
            }}
          />
          <button type="submit" className="btn btn-primary" disabled={save.busy || !name.trim()}>
            Save
          </button>
        </form>
      )}
      {save.error && <p className="error-text" role="alert">{save.error}</p>}
      {saved && (
        <p className="small hstack" role="status" style={{ color: 'var(--success)', gap: 6 }}>
          <Check size={14} aria-hidden="true" />
          <span className="truncate">Saved “{saved.name}” · {plural(countTabs(saved), 'page')}. Your tabs stay open.</span>
        </p>
      )}
    </section>
  );
}

function recency(w: Workspace): number {
  return Math.max(w.updatedAt, w.lastOpenedAt ?? 0);
}

function RecentWorkspaces({ store, live }: { store: Store; live: LiveTabs }) {
  const recent = useMemo(() => [...store.workspaces].sort((a, b) => recency(b) - recency(a)).slice(0, 4), [store.workspaces]);
  return (
    <section className="stack" style={{ gap: 6 }}>
      <div className="hstack">
        <h2 className="section-title">Workspaces</h2>
        <span className="spacer" />
        {store.workspaces.length > recent.length && (
          <button type="button" className="link-btn small" onClick={() => void openManager().then(() => window.close())}>
            All {store.workspaces.length}
          </button>
        )}
      </div>
      {recent.length === 0 ? (
        <Empty icon={<FolderOpen size={20} aria-hidden="true" />} title="No workspaces yet">
          <p className="small">Name this window above and save it. You can bring every tab back later with one click.</p>
        </Empty>
      ) : (
        <div className="list">
          {recent.map((w) => (
            <WorkspaceRow key={w.id} workspace={w} windowId={live.windowId} />
          ))}
        </div>
      )}
    </section>
  );
}

function WorkspaceRow({ workspace, windowId }: { workspace: Workspace; windowId: number }) {
  const open = useAction(() => call('workspace.restore', { id: workspace.id, windowId }));
  const groups = countGroups(workspace);
  return (
    <div className="row">
      <FaviconStack tabs={allTabs(workspace)} max={3} />
      <div className="row-main">
        <div className="row-title truncate">{workspace.name}</div>
        <div className="row-sub truncate">
          {open.error || `${plural(countTabs(workspace), 'tab')}${groups ? ` · ${plural(groups, 'group')}` : ''} · ${timeAgo(recency(workspace))}`}
        </div>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" disabled={open.busy} onClick={() => void open.run()}>
        {open.busy ? 'Opening…' : 'Open'}
      </button>
    </div>
  );
}

function FocusStrip({ store, onOpen }: { store: Store; onOpen: () => void }) {
  const { session, settings } = store;
  const now = useNow(!!session && !session.pausedAt);
  const start = useAction(() => call('focus.start', { minutes: settings.focusMinutes }));
  const toggle = useAction(() => call(session?.pausedAt ? 'focus.resume' : 'focus.pause', {}));
  return (
    <section className="focus-strip" aria-label="Focus">
      <Timer size={16} aria-hidden="true" style={{ color: 'var(--accent)' }} />
      {session ? (
        <>
          <button type="button" className="row-main link-btn" style={{ textAlign: 'left', color: 'inherit' }} onClick={onOpen}>
            <span className="tabular" style={{ fontWeight: 650 }}>{formatClock(remainingMs(session, now))}</span>
            <span className="muted small"> {session.pausedAt ? 'paused' : 'left'}{session.label ? ` · ${session.label}` : ''}</span>
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={toggle.busy} onClick={() => void toggle.run()}>
            {session.pausedAt ? <Play size={13} aria-hidden="true" /> : <Pause size={13} aria-hidden="true" />}
            {session.pausedAt ? 'Resume' : 'Pause'}
          </button>
        </>
      ) : (
        <>
          <div className="row-main">
            <div className="row-title">Focus session</div>
            <div className="row-sub">{start.error || `${settings.focusMinutes} minutes, no interruptions`}</div>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" disabled={start.busy} onClick={() => void start.run()}>
            <Play size={13} aria-hidden="true" />
            Start
          </button>
        </>
      )}
    </section>
  );
}

type Result =
  | { kind: 'tab'; key: string; tab: chrome.tabs.Tab }
  | { kind: 'workspace'; key: string; workspace: Workspace };

function SearchResults({ q, store, live }: { q: string; store: Store; live: LiveTabs }) {
  const results = useMemo<Result[]>(() => {
    const tabs = live.tabs
      .filter((t) => `${t.title ?? ''} ${tabUrl(t)}`.toLowerCase().includes(q))
      .slice(0, 30)
      .map((tab): Result => ({ kind: 'tab', key: `t${tab.id}`, tab }));
    const workspaces = store.workspaces
      .filter((w) => `${w.name} ${w.description} ${allTabs(w).map((t) => `${t.title} ${t.url}`).join(' ')}`.toLowerCase().includes(q))
      .slice(0, 6)
      .map((workspace): Result => ({ kind: 'workspace', key: `w${workspace.id}`, workspace }));
    return [...tabs, ...workspaces];
  }, [q, live.tabs, store.workspaces]);

  const [active, setActive] = useState(0);
  useEffect(() => setActive(0), [q]);
  const choose = useAction(async (result: Result) => {
    if (result.kind === 'tab') await activateTab(result.tab);
    else await call('workspace.restore', { id: result.workspace.id, windowId: live.windowId });
    window.close();
  });

  // The search field keeps focus; arrow keys move the highlight and Enter opens it.
  const latest = useRef({ results, active, choose });
  latest.current = { results, active, choose };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { results: list, active: index, choose: pick } = latest.current;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = Math.min(list.length - 1, Math.max(0, index + (e.key === 'ArrowDown' ? 1 : -1)));
        setActive(next);
        document.getElementById(`result-${next}`)?.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && list[index]) {
        e.preventDefault();
        void pick.run(list[index]);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  if (!results.length) {
    return <p className="muted" style={{ padding: '24px 8px', textAlign: 'center' }}>Nothing matches “{q}”.</p>;
  }
  const firstWorkspace = results.findIndex((r) => r.kind === 'workspace');
  return (
    <div className="list" role="listbox" aria-label="Search results">
      {results.map((result, i) => (
        <div key={result.key}>
          {i === 0 && result.kind === 'tab' && <div className="group-head">Open tabs</div>}
          {i === firstWorkspace && <div className="group-head">Workspaces</div>}
          <button
            type="button"
            id={`result-${i}`}
            role="option"
            aria-selected={i === active}
            className={`row${i === active ? ' active' : ''}`}
            onMouseEnter={() => setActive(i)}
            onClick={() => void choose.run(result)}
          >
            {result.kind === 'tab' ? (
              <>
                <Favicon src={result.tab.favIconUrl} pageUrl={tabUrl(result.tab)} />
                <span className="row-main">
                  <span className="row-title truncate" style={{ display: 'block' }}>{result.tab.title || tabUrl(result.tab)}</span>
                  <span className="row-sub truncate" style={{ display: 'block' }}>{siteLabel(tabUrl(result.tab))}</span>
                </span>
              </>
            ) : (
              <>
                <FolderOpen size={16} aria-hidden="true" style={{ color: 'var(--accent)' }} />
                <span className="row-main">
                  <span className="row-title truncate" style={{ display: 'block' }}>{result.workspace.name}</span>
                  <span className="row-sub truncate" style={{ display: 'block' }}>Open {plural(countTabs(result.workspace), 'tab')}</span>
                </span>
              </>
            )}
          </button>
        </div>
      ))}
      {choose.error && <p className="error-text" role="alert">{choose.error}</p>}
    </div>
  );
}
