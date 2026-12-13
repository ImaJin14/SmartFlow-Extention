import { FolderOpen, Layers, Lock, Puzzle, Settings as SettingsIcon, Sparkles, Timer, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatClock, remainingMs } from '../shared/focus';
import type { Store } from '../shared/types';
import { Logo } from '../ui/components';
import { useHashRoute, useNow, useStore, useTheme } from '../ui/hooks';
import { FocusPage } from './FocusPage';
import { FlowPage } from './FlowPage';
import { SettingsPage } from './SettingsPage';
import { SaveDialog, WorkspaceDetail, WorkspacesPage } from './Workspaces';

export function Manager() {
  const store = useStore();
  const route = useHashRoute();
  useTheme(store?.settings.theme);
  const section = route.split('/')[1] ?? 'workspaces';
  const session = store?.session ?? null;
  const now = useNow(!!session && !session.pausedAt);

  useEffect(() => {
    const names: Record<string, string> = { workspaces: 'Workspaces', focus: 'Focus', flow: 'Flow', settings: 'Settings', welcome: 'Welcome' };
    document.title = `${names[section] ?? 'Workspaces'} · SmartFlow`;
    window.scrollTo(0, 0);
  }, [section, route]);

  const link = (path: string, label: string, icon: React.ReactNode, extra?: React.ReactNode) => (
    <a className="nav-link" href={`#/${path}`} aria-current={section === path ? 'page' : undefined}>
      {icon}
      {label}
      {extra}
    </a>
  );

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={26} />
          SmartFlow
        </div>
        <nav aria-label="Main" style={{ display: 'contents' }}>
          {link('workspaces', 'Workspaces', <FolderOpen size={17} aria-hidden="true" />, store && store.workspaces.length > 0 && <span className="count">{store.workspaces.length}</span>)}
          {link('focus', 'Focus', <Timer size={17} aria-hidden="true" />, session && <span className="count tabular">{formatClock(remainingMs(session, now))}</span>)}
          {link('flow', 'Flow', <Sparkles size={17} aria-hidden="true" />)}
          {link('settings', 'Settings', <SettingsIcon size={17} aria-hidden="true" />)}
        </nav>
        <div className="sidebar-note">
          <Lock size={14} aria-hidden="true" style={{ flex: 'none', marginTop: 2 }} />
          <span>Workspaces and history stay in this browser. Flow sends what you ask to the AI provider you choose.</span>
        </div>
      </aside>
      <main>{store ? <Page store={store} route={route} section={section} /> : <div className="page" role="status" aria-label="Loading" />}</main>
    </div>
  );
}

function Page({ store, route, section }: { store: Store; route: string; section: string }) {
  if (section === 'focus') return <FocusPage store={store} />;
  if (section === 'flow') return <FlowPage focus={route.split('/')[2]} />;
  if (section === 'settings') return <SettingsPage store={store} />;
  if (section === 'welcome') return <Welcome store={store} />;
  const id = route.split('/')[2];
  return id ? <WorkspaceDetail store={store} id={decodeURIComponent(id)} /> : <WorkspacesPage store={store} />;
}

function Welcome({ store }: { store: Store }) {
  const [saving, setSaving] = useState(false);
  return (
    <div className="page">
      <div className="welcome stack" style={{ gap: 28 }}>
        <div className="stack" style={{ gap: 12 }}>
          <Logo size={48} />
          <h1>Pick up exactly where you left off.</h1>
          <p className="muted" style={{ fontSize: 16, maxWidth: 560 }}>
            SmartFlow saves a window’s tabs as a workspace and brings them back in one click, groups and pinned tabs included. A simple focus timer keeps you on one task at a time.
          </p>
          <div className="hstack" style={{ marginTop: 4 }}>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setSaving(true)}>
              Save this window as a workspace
            </button>
            <a className="btn btn-ghost btn-lg" href="#/workspaces">
              {store.workspaces.length ? 'Go to my workspaces' : 'Skip for now'}
            </a>
          </div>
        </div>

        <div className="steps">
          <div className="card step">
            <div className="empty-icon"><Layers size={20} aria-hidden="true" /></div>
            <strong>Save</strong>
            <span className="muted small">Name a window and save it. Your tabs stay open; nothing closes unless you close it.</span>
          </div>
          <div className="card step">
            <div className="empty-icon"><Undo2 size={20} aria-hidden="true" /></div>
            <strong>Return</strong>
            <span className="muted small">Open a workspace later and its pages, tab groups and pins come back. Changed your mind? Undo.</span>
          </div>
          <div className="card step">
            <div className="empty-icon"><Timer size={20} aria-hidden="true" /></div>
            <strong>Focus</strong>
            <span className="muted small">Start a timed session. The toolbar icon counts down, and your focused time is recorded honestly.</span>
          </div>
        </div>

        <div className="card card-pad hstack" style={{ gap: 14, alignItems: 'flex-start' }}>
          <div className="empty-icon" style={{ flex: 'none' }}><Puzzle size={20} aria-hidden="true" /></div>
          <div className="stack" style={{ gap: 4 }}>
            <strong>Keep SmartFlow one click away</strong>
            <span className="muted small">
              Click the puzzle icon in Chrome’s toolbar and pin SmartFlow, or press <span className="kbd">Alt</span> <span className="kbd">Shift</span> <span className="kbd">S</span> to open it from any tab.
            </span>
          </div>
        </div>

        <p className="small faint">
          Private by design: your workspaces and history are stored in this browser on this device. There is no account, and SmartFlow never reads the content of the pages you visit.
        </p>
      </div>
      <SaveDialog
        open={saving}
        onClose={() => setSaving(false)}
        onSaved={(w) => {
          window.location.hash = `#/workspaces/${w.id}`;
        }}
      />
    </div>
  );
}
