import { Copy, FolderPlus, Pin, Save, Sparkles, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { call } from '../shared/rpc';
import { domainSuggestions, duplicateTabIds } from '../shared/tidy';
import { GROUP_COLORS } from '../shared/types';
import type { GroupColor } from '../shared/types';
import { siteLabel, tabUrl } from '../shared/workspace';
import { activateTab, closeTabs, groupTabs } from '../ui/browser';
import { ColorPicker, Favicon, GroupDot, plural, SearchInput, Segmented } from '../ui/components';
import { useAction } from '../ui/hooks';
import type { LiveTabs } from '../ui/hooks';

type Scope = 'window' | 'all';
type Mode = null | 'group' | 'save';

function colorFor(text: string): GroupColor {
  let hash = 0;
  for (const ch of text) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return GROUP_COLORS[1 + (hash % (GROUP_COLORS.length - 1))]!;
}

export function TabsView({ live }: { live: LiveTabs }) {
  const [scope, setScope] = useState<Scope>('window');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<GroupColor>('blue');
  const [notice, setNotice] = useState('');

  const windowCount = new Set(live.tabs.map((t) => t.windowId)).size;
  const scoped = useMemo(() => live.tabs.filter((t) => scope === 'all' || t.windowId === live.windowId), [live, scope]);
  const q = filter.trim().toLowerCase();
  const visible = useMemo(() => (q ? scoped.filter((t) => `${t.title ?? ''} ${tabUrl(t)}`.toLowerCase().includes(q)) : scoped), [scoped, q]);
  const groupById = useMemo(() => new Map(live.groups.map((g) => [g.id, g])), [live.groups]);

  // Tabs can close at any moment; never keep a selection that points at a tab that is gone.
  useEffect(() => {
    const ids = new Set(live.tabs.map((t) => t.id));
    setSelected((old) => {
      const next = new Set([...old].filter((id) => ids.has(id)));
      return next.size === old.size ? old : next;
    });
  }, [live.tabs]);
  useEffect(() => {
    if (selected.size === 0) setMode(null);
  }, [selected.size]);

  const suggestions = useMemo(() => domainSuggestions(scoped).slice(0, 3), [scoped]);
  const duplicates = useMemo(
    () => duplicateTabIds(scoped, new Set(scoped.filter((t) => t.active).map((t) => t.id!))),
    [scoped],
  );

  const act = useAction(async (task: () => Promise<unknown>, done?: string) => {
    await task();
    setSelected(new Set());
    setMode(null);
    setName('');
    setNotice(done ?? '');
  });

  const windows = useMemo(() => {
    const map = new Map<number, chrome.tabs.Tab[]>();
    for (const tab of visible) map.set(tab.windowId, [...(map.get(tab.windowId) ?? []), tab]);
    return [...map.entries()]
      .sort(([a], [b]) => Number(b === live.windowId) - Number(a === live.windowId) || a - b)
      .map(([id, tabs]) => ({ id, tabs: tabs.sort((a, b) => a.index - b.index) }));
  }, [visible, live.windowId]);

  const toggle = (id: number) =>
    setSelected((old) => {
      const next = new Set(old);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const ids = [...selected];
  const firstSelected = live.tabs.find((t) => t.id !== undefined && selected.has(t.id));

  return (
    <>
      <div className="popup-body" style={{ gap: 10 }}>
        <div className="hstack">
          <div className="spacer">
            <SearchInput placeholder="Filter tabs" aria-label="Filter tabs" value={filter} onChange={(e) => setFilter(e.target.value)} />
          </div>
          {windowCount > 1 && (
            <Segmented<Scope>
              label="Which windows"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'window', label: 'This window' },
                { value: 'all', label: 'All' },
              ]}
            />
          )}
        </div>

        {!q && (suggestions.length > 0 || duplicates.length > 0) && (
          <div className="hstack" style={{ flexWrap: 'wrap', gap: 6 }} aria-label="Tidy up">
            <Sparkles size={14} aria-hidden="true" className="faint" />
            {suggestions.map((s) => (
              <button
                key={`${s.host}${s.tabIds[0]}`}
                type="button"
                className="chip"
                title={`Group the ${s.tabIds.length} loose ${s.host} tabs`}
                onClick={() => void act.run(() => groupTabs(s.tabIds, s.title, colorFor(s.host)), `Grouped ${s.tabIds.length} ${s.host} tabs.`)}
              >
                <FolderPlus size={12} aria-hidden="true" />
                Group {s.tabIds.length} from {s.host}
              </button>
            ))}
            {duplicates.length > 0 && (
              <button
                type="button"
                className="chip"
                title="Close tabs that repeat a page you already have open"
                onClick={() => void act.run(() => closeTabs(duplicates), `Closed ${plural(duplicates.length, 'duplicate')}.`)}
              >
                <Copy size={12} aria-hidden="true" />
                Close {plural(duplicates.length, 'duplicate')}
              </button>
            )}
          </div>
        )}

        {notice && !act.error && <p className="small" role="status" style={{ color: 'var(--success)' }}>{notice}</p>}
        {act.error && <p className="error-text" role="alert">{act.error}</p>}

        {visible.length === 0 ? (
          <p className="muted" style={{ padding: '24px 8px', textAlign: 'center' }}>
            {q ? `No tabs match “${filter.trim()}”.` : 'No tabs here.'}
          </p>
        ) : (
          <div className="list">
            {windows.map((win, wi) => (
              <div key={win.id}>
                {scope === 'all' && windowCount > 1 && (
                  <div className="group-head section-title" style={{ paddingLeft: 8 }}>
                    {win.id === live.windowId ? 'This window' : `Window ${wi + 1}`} · {win.tabs.length}
                  </div>
                )}
                {win.tabs.map((tab, i) => {
                  const group = tab.groupId >= 0 ? groupById.get(tab.groupId) : undefined;
                  const startsGroup = group && win.tabs[i - 1]?.groupId !== tab.groupId;
                  const url = tabUrl(tab);
                  const title = tab.title || url || 'New tab';
                  return (
                    <div key={tab.id}>
                      {startsGroup && (
                        <div className="group-head">
                          <GroupDot color={group.color} />
                          <span className="truncate">{group.title || 'Unnamed group'}</span>
                        </div>
                      )}
                      <div className={`row${tab.active && tab.windowId === live.windowId ? ' active' : ''}`} style={group ? { paddingLeft: 16 } : undefined}>
                        <input
                          type="checkbox"
                          className="check"
                          aria-label={`Select ${title}`}
                          checked={selected.has(tab.id!)}
                          onChange={() => toggle(tab.id!)}
                        />
                        <button type="button" className="plain row-main hstack" style={{ gap: 10 }} onClick={() => void activateTab(tab).then(() => window.close())}>
                          <Favicon src={tab.favIconUrl} pageUrl={url} />
                          <span className="row-main">
                            <span className="row-title truncate" style={{ display: 'block' }}>{title}</span>
                            <span className="row-sub truncate" style={{ display: 'block' }}>{siteLabel(url)}</span>
                          </span>
                        </button>
                        {tab.pinned && <Pin size={12} className="faint" aria-label="Pinned" />}
                        <button type="button" className="icon-btn danger reveal" aria-label={`Close ${title}`} title="Close tab" onClick={() => void closeTabs([tab.id!])}>
                          <X size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>

      {selected.size > 0 ? (
        <form
          className="selection-bar"
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === 'group') void act.run(() => groupTabs(ids, name.trim(), color, firstSelected?.windowId), `Grouped ${plural(ids.length, 'tab')}.`);
            if (mode === 'save') void act.run(() => call('workspace.save', { name, scope: 'tabs', tabIds: ids }), `Saved “${name.trim()}”.`);
          }}
        >
          {mode === null ? (
            <>
              <span>{selected.size} selected</span>
              <span className="spacer" />
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('group')}>
                <FolderPlus size={13} aria-hidden="true" />
                Group
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('save')}>
                <Save size={13} aria-hidden="true" />
                Save
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={act.busy} onClick={() => void act.run(() => closeTabs(ids), `Closed ${plural(ids.length, 'tab')}.`)}>
                Close
              </button>
              <button type="button" className="icon-btn" aria-label="Clear selection" title="Clear selection" onClick={() => setSelected(new Set())}>
                <X size={14} aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="stack spacer" style={{ gap: 8 }}>
              <div className="hstack">
                <input
                  className="input"
                  autoFocus
                  maxLength={80}
                  placeholder={mode === 'group' ? 'Group name (optional)' : 'Workspace name'}
                  aria-label={mode === 'group' ? 'Group name' : 'Workspace name'}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <button type="submit" className="btn btn-primary" disabled={act.busy || (mode === 'save' && !name.trim())}>
                  {mode === 'group' ? `Group ${ids.length}` : `Save ${ids.length}`}
                </button>
                <button type="button" className="icon-btn" aria-label="Cancel" title="Cancel" onClick={() => setMode(null)}>
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
              {mode === 'group' && <ColorPicker value={color} onChange={setColor} />}
            </div>
          )}
        </form>
      ) : (
        <footer className="popup-foot small muted">
          <span>
            {plural(scoped.length, 'tab')}
            {scope === 'all' && windowCount > 1 ? ` in ${windowCount} windows` : ''} · tick tabs to group, save or close them
          </span>
        </footer>
      )}
    </>
  );
}
