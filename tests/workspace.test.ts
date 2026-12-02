import { describe, expect, it } from 'vitest';
import {
  buildSnapshot,
  cleanName,
  countTabs,
  exportWorkspaces,
  isSavableUrl,
  parseImport,
  planRestore,
  siteLabel,
  suggestName,
  uniqueName,
  withoutTab,
} from '../src/shared/workspace';
import type { LiveGroup, LiveTab } from '../src/shared/workspace';
import type { Workspace } from '../src/shared/types';

const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const tab = (over: Partial<LiveTab> & { url: string }): LiveTab => ({ windowId: 1, index: 0, pinned: false, groupId: -1, title: 'Page', ...over });

describe('snapshots', () => {
  const groups: LiveGroup[] = [{ id: 7, title: 'Research', color: 'purple', collapsed: true }];

  it('keeps order, pins, groups and windows, and skips pages that cannot be reopened', () => {
    const tabs = [
      tab({ url: 'https://b.com/2', index: 2, groupId: 7 }),
      tab({ url: 'https://a.com/', index: 0, pinned: true, favIconUrl: 'https://a.com/icon.png' }),
      tab({ url: 'https://b.com/1', index: 1, groupId: 7 }),
      tab({ url: 'chrome://settings', index: 3 }),
      tab({ url: 'chrome-extension://abc/manager.html', index: 4 }),
      tab({ url: 'https://c.com/', index: 0, windowId: 2, groupId: 99 }),
    ];
    const { windows, saved, skipped } = buildSnapshot(tabs, groups, ids());
    expect(saved).toBe(4);
    expect(skipped).toBe(2);
    expect(windows).toHaveLength(2);
    const [first, second] = windows;
    expect(first!.tabs.map((t) => t.url)).toEqual(['https://a.com/', 'https://b.com/1', 'https://b.com/2']);
    expect(first!.tabs[0]).toMatchObject({ pinned: true, favIconUrl: 'https://a.com/icon.png' });
    expect(first!.groups).toEqual([{ id: expect.any(String), title: 'Research', color: 'purple', collapsed: true }]);
    expect(first!.tabs[1]!.groupId).toBe(first!.groups[0]!.id);
    expect(first!.tabs[2]!.groupId).toBe(first!.groups[0]!.id);
    // A tab whose group is unknown is saved ungrouped rather than dropped.
    expect(second!.tabs[0]!.groupId).toBeUndefined();
    expect(second!.groups).toEqual([]);
  });

  it('uses the pending URL of a tab that is still loading, and the URL as a fallback title', () => {
    const { windows } = buildSnapshot([{ windowId: 1, index: 0, pinned: false, groupId: -1, pendingUrl: 'https://x.com/a', title: ' ' }], [], ids());
    expect(windows[0]!.tabs[0]).toMatchObject({ url: 'https://x.com/a', title: 'https://x.com/a' });
  });

  it('does not store browser-internal favicon addresses', () => {
    const { windows } = buildSnapshot([tab({ url: 'https://x.com/', favIconUrl: 'chrome://favicon/x' })], [], ids());
    expect(windows[0]!.tabs[0]!.favIconUrl).toBeUndefined();
  });

  it('only treats web pages as savable', () => {
    expect(isSavableUrl('https://example.com')).toBe(true);
    expect(isSavableUrl('http://localhost:3000')).toBe(true);
    expect(isSavableUrl('chrome://newtab')).toBe(false);
    expect(isSavableUrl('javascript:alert(1)')).toBe(false);
    expect(isSavableUrl('file:///etc/passwd')).toBe(false);
    expect(isSavableUrl(undefined)).toBe(false);
  });
});

const workspace = (urls: string[][]): Workspace => ({
  id: 'w',
  name: 'W',
  description: '',
  createdAt: 1,
  updatedAt: 1,
  windows: urls.map((list, w) => ({
    id: `win${w}`,
    groups: [{ id: `g${w}`, title: 'G', color: 'blue', collapsed: false }],
    tabs: list.map((url, i) => ({ id: `t${w}-${i}`, url, title: url, pinned: false, ...(i === 0 ? { groupId: `g${w}` } : {}) })),
  })),
});

describe('restore planning', () => {
  it('opens everything when not skipping open pages', () => {
    const plan = planRestore(workspace([['https://a/', 'https://b/']]), ['https://a/'], false);
    expect(plan.skipped).toBe(0);
    expect(plan.windows[0]!.tabs).toHaveLength(2);
  });

  it('skips pages whose exact address is open and drops windows left empty', () => {
    const plan = planRestore(workspace([['https://a/', 'https://b/'], ['https://c/']]), ['https://a/', 'https://c/', 'https://z/'], true);
    expect(plan.skipped).toBe(2);
    expect(plan.windows).toHaveLength(1);
    expect(plan.windows[0]!.tabs.map((t) => t.url)).toEqual(['https://b/']);
  });

  it('treats query strings and fragments as different pages', () => {
    const plan = planRestore(workspace([['https://a/?q=1', 'https://a/#top']]), ['https://a/'], true);
    expect(plan.skipped).toBe(0);
  });

  it('lets one open tab stand in for only one saved copy', () => {
    const plan = planRestore(workspace([['https://a/', 'https://a/', 'https://a/']]), ['https://a/', 'https://a/'], true);
    expect(plan.skipped).toBe(2);
    expect(plan.windows[0]!.tabs).toHaveLength(1);
  });
});

describe('editing', () => {
  it('removes a page along with a group or window it leaves empty', () => {
    const w = workspace([['https://a/', 'https://b/'], ['https://c/']]);
    const once = withoutTab(w, 't0-0');
    expect(countTabs(once)).toBe(2);
    expect(once.windows[0]!.groups).toEqual([]);
    const twice = withoutTab(once, 't1-0');
    expect(twice.windows).toHaveLength(1);
    expect(countTabs(w)).toBe(3);
  });

  it('cleans names and keeps them unique', () => {
    expect(cleanName('  My   project \n')).toBe('My project');
    expect(cleanName('x'.repeat(200))).toHaveLength(80);
    expect(cleanName(undefined)).toBe('');
    expect(uniqueName('Work', ['Play'])).toBe('Work');
    expect(uniqueName('Work', ['work', 'Work (2)'])).toBe('Work (3)');
  });

  it('suggests a name from a single titled group, else the busiest site', () => {
    const tabs = [tab({ url: 'https://github.com/a', groupId: 7 }), tab({ url: 'https://github.com/b', groupId: 7 })];
    expect(suggestName(tabs, [{ id: 7, title: 'Client Portal', color: 'blue', collapsed: false }])).toBe('Client Portal');
    expect(suggestName([...tabs, tab({ url: 'https://www.docs.com/' })], [])).toBe('github.com + 1 more');
    expect(suggestName([tab({ url: 'https://github.com/a' })], [])).toBe('github.com');
    expect(suggestName([tab({ url: 'chrome://newtab' })], [])).toBe('');
  });

  it('labels where a page lives', () => {
    expect(siteLabel('https://www.example.com/a')).toBe('example.com');
    expect(siteLabel('chrome-extension://abcdef/manager.html')).toBe('Extension page');
    expect(siteLabel('chrome://settings')).toBe('Browser page');
  });
});

describe('backup files', () => {
  const now = 5_000;

  it('round-trips workspaces with fresh IDs and intact structure', () => {
    const original = workspace([['https://a/', 'https://b/'], ['https://c/']]);
    original.name = 'Thesis';
    original.description = 'Notes';
    const [copy] = parseImport(exportWorkspaces([original], now), ids(), now);
    expect(copy).toMatchObject({ name: 'Thesis', description: 'Notes', updatedAt: now });
    expect(copy!.id).not.toBe(original.id);
    expect(copy!.windows.map((w) => w.tabs.map((t) => t.url))).toEqual([['https://a/', 'https://b/'], ['https://c/']]);
    const firstWindow = copy!.windows[0]!;
    expect(firstWindow.groups).toHaveLength(1);
    expect(firstWindow.tabs[0]!.groupId).toBe(firstWindow.groups[0]!.id);
    expect(firstWindow.tabs[0]!.groupId).not.toBe('g0');
    expect(firstWindow.tabs[1]!.groupId).toBeUndefined();
  });

  it('rejects files that are not SmartFlow backups', () => {
    expect(() => parseImport('not json', ids(), now)).toThrow('not valid JSON');
    expect(() => parseImport('{"workspaces":[]}', ids(), now)).toThrow('not a SmartFlow backup');
    expect(() => parseImport('[]', ids(), now)).toThrow('not a SmartFlow backup');
    expect(() => parseImport(JSON.stringify({ format: 'smartflow-workspaces', version: 99, workspaces: [] }), ids(), now)).toThrow('newer version');
    expect(() => parseImport(JSON.stringify({ format: 'smartflow-workspaces', version: 1, workspaces: [] }), ids(), now)).toThrow('no workspaces');
    expect(() => parseImport('x'.repeat(5 * 1024 * 1024 + 1), ids(), now)).toThrow('larger than 5 MB');
  });

  it('drops unsafe addresses, unknown fields and bad values instead of trusting them', () => {
    const file = JSON.stringify({
      format: 'smartflow-workspaces',
      version: 1,
      workspaces: [
        {
          id: 'keep-me',
          name: '   ',
          description: 42,
          createdAt: 'yesterday',
          evil: '<script>',
          windows: [
            {
              groups: [{ id: 'g', title: 'x'.repeat(300), color: 'ultraviolet', collapsed: 'yes' }, 'junk'],
              tabs: [
                { url: 'javascript:alert(1)', title: 'bad' },
                { url: 'file:///etc/passwd' },
                { url: 'https://ok.com/', title: 7, groupId: 'g', pinned: 'true', favIconUrl: 'javascript:1', extra: true },
                null,
              ],
            },
            { tabs: [{ url: 'chrome://settings' }] },
          ],
        },
        { name: 'No pages', windows: [] },
        'junk',
      ],
    });
    const result = parseImport(file, ids(), now);
    expect(result).toHaveLength(1);
    const w = result[0]!;
    expect(w.name).toBe('Imported workspace');
    expect(w.description).toBe('');
    expect(w.createdAt).toBe(now);
    expect(w).not.toHaveProperty('evil');
    expect(w.windows).toHaveLength(1);
    expect(w.windows[0]!.tabs).toEqual([{ id: expect.any(String), url: 'https://ok.com/', title: 'https://ok.com/', pinned: false, groupId: w.windows[0]!.groups[0]!.id }]);
    expect(w.windows[0]!.groups[0]).toMatchObject({ color: 'grey', collapsed: false });
    expect(w.windows[0]!.groups[0]!.title).toHaveLength(80);
  });
});
