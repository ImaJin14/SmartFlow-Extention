import {
  AppWindow,
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  MoreHorizontal,
  Pin,
  Plus,
  RefreshCw,
  SquareArrowOutUpRight,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { call } from '../shared/rpc';
import type { RestoreTarget, SaveScope, Store, TrashedWorkspace, Workspace } from '../shared/types';
import {
  allTabs,
  countGroups,
  countTabs,
  exportWorkspaces,
  hostname,
  isSavableUrl,
  MAX_DESCRIPTION,
  suggestName,
  tabUrl,
  TRASH_DAYS,
} from '../shared/workspace';
import { downloadText } from '../ui/browser';
import { Dialog, Empty, Favicon, FaviconStack, GroupDot, Menu, plural, RestoreBanner, SearchInput, Segmented, timeAgo } from '../ui/components';
import type { MenuItem } from '../ui/components';
import { useAction, useLiveTabs } from '../ui/hooks';
import type { LiveTabs } from '../ui/hooks';

function fileName(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspaces';
  return `smartflow-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
}

export function exportToFile(workspaces: Workspace[], name: string): void {
  downloadText(fileName(name), exportWorkspaces(workspaces, Date.now()));
}

function summaryLine(w: Workspace): string {
  const groups = countGroups(w);
  const windows = w.windows.length;
  return [plural(countTabs(w), 'tab'), groups ? plural(groups, 'group') : '', windows > 1 ? plural(windows, 'window') : '']
    .filter(Boolean)
    .join(' · ');
}

/** Counts the web pages a save would capture, leaving out SmartFlow's own tab. */
function savableIn(live: LiveTabs, scope: SaveScope): chrome.tabs.Tab[] {
  return live.tabs.filter((t) => (scope === 'all' || t.windowId === live.windowId) && isSavableUrl(tabUrl(t)));
}

export function SaveDialog({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: (w: Workspace) => void }) {
  const live = useLiveTabs();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scope, setScope] = useState<SaveScope>('window');
  const tabs = live ? savableIn(live, scope) : [];
  const windowCount = live ? new Set(live.tabs.map((t) => t.windowId)).size : 1;

  useEffect(() => {
    if (open && live) setName(suggestName(savableIn(live, 'window'), live.groups));
    if (!open) {
      setDescription('');
      setScope('window');
    }
    // Only when the dialog opens: the suggestion must not overwrite what the user types.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const save = useAction(async () => {
    const workspace = await call('workspace.save', { name, description, scope, windowId: live?.windowId });
    onSaved?.(workspace);
    onClose();
  });

  return (
    <Dialog open={open} onClose={onClose} title="Save a workspace">
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save.run();
        }}
      >
        {windowCount > 1 && (
          <Segmented<SaveScope>
            label="What to save"
            block
            value={scope}
            onChange={setScope}
            options={[
              { value: 'window', label: 'This window' },
              { value: 'all', label: `All ${windowCount} windows` },
            ]}
          />
        )}
        <label className="field">
          <span>Name</span>
          <input className="input" autoFocus required maxLength={80} value={name} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="field">
          <span>Description (optional)</span>
          <textarea className="textarea" maxLength={MAX_DESCRIPTION} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <p className="small muted">
          {tabs.length
            ? `Saves ${plural(tabs.length, 'web page')} with their groups and pinned state. Your tabs stay open.`
            : 'There are no web pages to save here. Browser pages such as chrome:// can’t be saved.'}
        </p>
        {save.error && <p className="error-text" role="alert">{save.error}</p>}
        <div className="dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={save.busy || !tabs.length || !name.trim()}>
            Save workspace
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const confirm = useAction(async () => {
    await onConfirm();
    onClose();
  });
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="muted">{body}</p>
      {confirm.error && <p className="error-text" role="alert">{confirm.error}</p>}
      <div className="dialog-actions">
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={confirm.busy} onClick={() => void confirm.run()}>
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}

export { ConfirmDialog };

/** The actions shared by a workspace card and its detail page. */
function useWorkspaceMenu(workspace: Workspace, live: LiveTabs | null, onError: (message: string) => void, onDeleted?: () => void) {
  const [refreshing, setRefreshing] = useState(false);
  const guard = (task: () => Promise<unknown>) => () => void task().catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)));
  const open = (target?: RestoreTarget) => call('workspace.restore', { id: workspace.id, target, windowId: live?.windowId });
  const items: MenuItem[] = [
    { label: 'Open in a new window', icon: <SquareArrowOutUpRight size={15} aria-hidden="true" />, onSelect: guard(() => open('new-window')) },
    { label: 'Open in this window', icon: <AppWindow size={15} aria-hidden="true" />, onSelect: guard(() => open('current-window')) },
    { label: 'Update from this window…', icon: <RefreshCw size={15} aria-hidden="true" />, separatorBefore: true, onSelect: () => setRefreshing(true) },
    { label: 'Duplicate', icon: <Copy size={15} aria-hidden="true" />, onSelect: guard(() => call('workspace.duplicate', { id: workspace.id })) },
    { label: 'Export as file', icon: <Download size={15} aria-hidden="true" />, onSelect: () => exportToFile([workspace], workspace.name) },
    {
      label: 'Delete',
      icon: <Trash2 size={15} aria-hidden="true" />,
      danger: true,
      separatorBefore: true,
      onSelect: guard(async () => {
        await call('workspace.delete', { id: workspace.id });
        onDeleted?.();
      }),
    },
  ];
  const incoming = live ? savableIn(live, 'window').length : 0;
  const dialog = (
    <ConfirmDialog
      open={refreshing}
      onClose={() => setRefreshing(false)}
      title={`Update “${workspace.name}”?`}
      body={
        incoming
          ? `This replaces the ${plural(countTabs(workspace), 'saved page')} with the ${plural(incoming, 'web page')} open in this window. The name and description are kept.`
          : 'There are no web pages open in this window to save.'
      }
      confirmLabel="Replace saved pages"
      onConfirm={() => call('workspace.refresh', { id: workspace.id, scope: 'window', windowId: live?.windowId })}
    />
  );
  return { items, dialog, open };
}

function WorkspaceCard({ workspace, live, onError }: { workspace: Workspace; live: LiveTabs | null; onError: (m: string) => void }) {
  const menu = useWorkspaceMenu(workspace, live, onError);
  const open = useAction(() => menu.open());
  useEffect(() => {
    if (open.error) onError(open.error);
  }, [open.error, onError]);
  return (
    <article className="card ws-card">
      <div className="hstack">
        <FaviconStack tabs={allTabs(workspace)} max={5} />
        <span className="spacer" />
        <Menu label={`More actions for ${workspace.name}`} trigger={<MoreHorizontal size={16} aria-hidden="true" />} items={menu.items} />
      </div>
      <div>
        <a className="ws-card-title" href={`#/workspaces/${workspace.id}`}>
          {workspace.name}
        </a>
        {workspace.description && <p className="ws-card-desc">{workspace.description}</p>}
      </div>
      <div className="ws-card-foot">
        <span className="small muted truncate">
          {summaryLine(workspace)} · {timeAgo(workspace.updatedAt)}
        </span>
        <span className="spacer" />
        <button type="button" className="btn btn-primary btn-sm" disabled={open.busy} onClick={() => void open.run()}>
          {open.busy ? 'Opening…' : 'Open'}
        </button>
      </div>
      {menu.dialog}
    </article>
  );
}

function Trash({ trash, onError }: { trash: TrashedWorkspace[]; onError: (m: string) => void }) {
  if (!trash.length) return null;
  const guard = (task: () => Promise<unknown>) => () => void task().catch((e: unknown) => onError(e instanceof Error ? e.message : String(e)));
  return (
    <details className="card" style={{ marginTop: 28 }}>
      <summary className="card-pad" style={{ cursor: 'pointer', fontWeight: 600 }}>
        Recently deleted ({trash.length})
      </summary>
      <div style={{ padding: '0 8px 8px' }}>
        <p className="small muted" style={{ padding: '0 8px 8px' }}>
          Deleted workspaces are kept for {TRASH_DAYS} days, then removed for good.
        </p>
        {trash.map(({ workspace, deletedAt }) => (
          <div className="row" key={workspace.id}>
            <FaviconStack tabs={allTabs(workspace)} max={3} />
            <div className="row-main">
              <div className="row-title truncate">{workspace.name}</div>
              <div className="row-sub">
                {summaryLine(workspace)} · deleted {timeAgo(deletedAt)}
              </div>
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={guard(() => call('workspace.recover', { id: workspace.id }))}>
              Restore
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={guard(() => call('workspace.purge', { id: workspace.id }))}>
              Delete forever
            </button>
          </div>
        ))}
      </div>
    </details>
  );
}

type Sort = 'recent' | 'name';

export function WorkspacesPage({ store }: { store: Store }) {
  const live = useLiveTabs();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const list = store.workspaces.filter(
      (w) => !q || `${w.name} ${w.description} ${allTabs(w).map((t) => `${t.title} ${t.url}`).join(' ')}`.toLowerCase().includes(q),
    );
    return list.sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : Math.max(b.updatedAt, b.lastOpenedAt ?? 0) - Math.max(a.updatedAt, a.lastOpenedAt ?? 0),
    );
  }, [store.workspaces, q, sort]);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Workspaces</h1>
          <p>Saved sets of tabs you can bring back whenever you need them.</p>
        </div>
        <span className="spacer" />
        <button type="button" className="btn btn-primary" onClick={() => setSaving(true)}>
          <Plus size={16} aria-hidden="true" />
          Save current tabs
        </button>
      </header>

      <div className="stack" style={{ marginBottom: 16 }}>
        <RestoreBanner />
        {error && (
          <div className="banner error" role="alert">
            <span className="spacer">{error}</span>
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setError('')}>
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {store.workspaces.length === 0 ? (
        <div className="card">
          <Empty icon={<FolderOpen size={22} aria-hidden="true" />} title="No workspaces yet">
            <p style={{ maxWidth: 380 }}>
              A workspace remembers a window’s tabs, groups and pinned pages. Save one before you switch tasks, then reopen it in a click.
            </p>
            <button type="button" className="btn btn-primary" style={{ marginTop: 8 }} onClick={() => setSaving(true)}>
              Save current tabs
            </button>
          </Empty>
        </div>
      ) : (
        <>
          <div className="toolbar">
            <SearchInput placeholder="Search workspaces and saved pages" aria-label="Search workspaces" value={query} onChange={(e) => setQuery(e.target.value)} />
            <span className="spacer" />
            <Segmented<Sort>
              label="Sort by"
              value={sort}
              onChange={setSort}
              options={[
                { value: 'recent', label: 'Recent' },
                { value: 'name', label: 'Name' },
              ]}
            />
          </div>
          {shown.length === 0 ? (
            <p className="muted" style={{ padding: '32px 0', textAlign: 'center' }}>No workspaces match “{query.trim()}”.</p>
          ) : (
            <div className="grid-cards">
              {shown.map((w) => (
                <WorkspaceCard key={w.id} workspace={w} live={live} onError={setError} />
              ))}
            </div>
          )}
        </>
      )}

      <Trash trash={store.trash} onError={setError} />
      <SaveDialog open={saving} onClose={() => setSaving(false)} />
    </div>
  );
}

export function WorkspaceDetail({ store, id }: { store: Store; id: string }) {
  const live = useLiveTabs();
  const workspace = store.workspaces.find((w) => w.id === id);
  const [name, setName] = useState(workspace?.name ?? '');
  const [description, setDescription] = useState(workspace?.description ?? '');
  const [error, setError] = useState('');
  useEffect(() => {
    setName(workspace?.name ?? '');
    setDescription(workspace?.description ?? '');
    // Reset the fields when the stored values change, not on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace?.name, workspace?.description]);

  if (!workspace) {
    return (
      <div className="page">
        <a className="btn btn-ghost btn-sm" href="#/workspaces" style={{ marginLeft: -10 }}>
          <ArrowLeft size={14} aria-hidden="true" />
          Workspaces
        </a>
        <Empty icon={<FolderOpen size={22} aria-hidden="true" />} title="This workspace no longer exists">
          <p>It may have been deleted. Check Recently deleted on the Workspaces page.</p>
        </Empty>
      </div>
    );
  }
  return <DetailBody key={workspace.id} {...{ workspace, live, name, setName, description, setDescription, error, setError }} />;
}

function DetailBody({
  workspace,
  live,
  name,
  setName,
  description,
  setDescription,
  error,
  setError,
}: {
  workspace: Workspace;
  live: LiveTabs | null;
  name: string;
  setName: (v: string) => void;
  description: string;
  setDescription: (v: string) => void;
  error: string;
  setError: (v: string) => void;
}) {
  const menu = useWorkspaceMenu(workspace, live, setError, () => {
    window.location.hash = '#/workspaces';
  });
  const open = useAction(() => menu.open());
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const commit = (patch: { name?: string; description?: string }) => {
    if (patch.name !== undefined && !patch.name.trim()) return setName(workspace.name);
    if (patch.name?.trim() === workspace.name || patch.description === workspace.description) return;
    void call('workspace.edit', { id: workspace.id, ...patch }).catch(fail);
  };
  const total = countTabs(workspace);

  return (
    <div className="page">
      <a className="btn btn-ghost btn-sm" href="#/workspaces" style={{ marginLeft: -10, marginBottom: 10 }}>
        <ArrowLeft size={14} aria-hidden="true" />
        Workspaces
      </a>
      <header className="page-head" style={{ alignItems: 'center' }}>
        <div className="spacer" style={{ minWidth: 0 }}>
          <input
            className="title-input"
            aria-label="Workspace name"
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => commit({ name })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
          <p className="small">
            {summaryLine(workspace)} · updated {timeAgo(workspace.updatedAt)}
            {workspace.lastOpenedAt ? ` · opened ${timeAgo(workspace.lastOpenedAt)}` : ''}
          </p>
        </div>
        <button type="button" className="btn btn-primary" disabled={open.busy} onClick={() => void open.run()}>
          <ExternalLink size={15} aria-hidden="true" />
          {open.busy ? 'Opening…' : `Open ${plural(total, 'tab')}`}
        </button>
        <Menu label="More actions" trigger={<MoreHorizontal size={18} aria-hidden="true" />} items={menu.items} />
      </header>

      <div className="stack" style={{ marginBottom: 16 }}>
        <RestoreBanner />
        {(error || open.error) && <div className="banner error" role="alert">{error || open.error}</div>}
        <textarea
          className="textarea"
          style={{ minHeight: 52 }}
          aria-label="Description"
          placeholder="Add a note about what this workspace is for"
          maxLength={MAX_DESCRIPTION}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onBlur={() => commit({ description })}
        />
      </div>

      <div className="stack" style={{ gap: 14 }}>
        {workspace.windows.map((win, wi) => (
          <section className="card" key={win.id} style={{ padding: 8 }}>
            {workspace.windows.length > 1 && (
              <h2 className="section-title" style={{ padding: '8px 8px 4px' }}>
                Window {wi + 1} · {plural(win.tabs.length, 'tab')}
              </h2>
            )}
            <div className="list">
              {win.tabs.map((tab, i) => {
                const group = tab.groupId ? win.groups.find((g) => g.id === tab.groupId) : undefined;
                const startsGroup = group && win.tabs[i - 1]?.groupId !== tab.groupId;
                return (
                  <div key={tab.id}>
                    {startsGroup && (
                      <div className="group-head">
                        <GroupDot color={group.color} />
                        <span className="truncate">{group.title || 'Unnamed group'}</span>
                      </div>
                    )}
                    <div className="row" style={group ? { paddingLeft: 20 } : undefined}>
                      <Favicon src={tab.favIconUrl} pageUrl={tab.url} />
                      <div className="row-main">
                        <a className="row-title truncate" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }} href={tab.url} target="_blank" rel="noreferrer" title={tab.url}>
                          {tab.title}
                        </a>
                        <div className="row-sub truncate">{hostname(tab.url)}</div>
                      </div>
                      {tab.pinned && <Pin size={13} className="faint" aria-label="Pinned" />}
                      <button
                        type="button"
                        className="icon-btn danger reveal"
                        aria-label={`Remove ${tab.title} from this workspace`}
                        title={total > 1 ? 'Remove from workspace' : 'A workspace needs at least one page'}
                        disabled={total <= 1}
                        onClick={() => void call('workspace.removeTab', { id: workspace.id, tabId: tab.id }).catch(fail)}
                      >
                        <X size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
      <p className="small faint" style={{ marginTop: 14 }}>
        Opening a workspace reopens these pages. It can’t bring back unsaved form entries, sign-ins or scroll positions.
      </p>
      {menu.dialog}
    </div>
  );
}
