import { GROUP_COLORS } from './types';
import type { GroupColor, SavedGroup, SavedTab, SavedWindow, Workspace } from './types';

export const MAX_NAME = 80;
export const MAX_DESCRIPTION = 500;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_WORKSPACES = 500;
export const MAX_IMPORT_TABS = 2000;
export const TRASH_DAYS = 30;
export const EXPORT_FORMAT = 'smartflow-workspaces';
export const EXPORT_VERSION = 1;

/** The parts of a Chrome tab that a snapshot needs. */
export interface LiveTab {
  id?: number;
  windowId: number;
  index: number;
  url?: string;
  pendingUrl?: string;
  title?: string;
  favIconUrl?: string;
  pinned: boolean;
  groupId: number;
}

export interface LiveGroup {
  id: number;
  title?: string;
  color: string;
  collapsed: boolean;
}

/** Only ordinary web pages can be reopened by an extension. */
export function isSavableUrl(url: string | undefined): url is string {
  return !!url && /^https?:\/\//i.test(url);
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/** A short label for where a page lives: its site, or a plain description for browser pages. */
export function siteLabel(url: string): string {
  if (/^chrome-extension:/i.test(url)) return 'Extension page';
  if (/^(chrome|edge|brave|about|devtools):/i.test(url)) return 'Browser page';
  if (/^file:/i.test(url)) return 'Local file';
  return hostname(url) || url;
}

export function tabUrl(tab: Pick<LiveTab, 'url' | 'pendingUrl'>): string {
  return tab.url || tab.pendingUrl || '';
}

function toColor(color: string): GroupColor {
  return (GROUP_COLORS as readonly string[]).includes(color) ? (color as GroupColor) : 'grey';
}

export function cleanName(name: unknown): string {
  return String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
}

/**
 * Converts live tabs into saved windows, keeping window order, tab order,
 * pinned state and tab groups. Pages an extension cannot reopen are counted, not saved.
 */
export function buildSnapshot(
  tabs: LiveTab[],
  groups: LiveGroup[],
  newId: () => string,
): { windows: SavedWindow[]; saved: number; skipped: number } {
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const byWindow = new Map<number, LiveTab[]>();
  let skipped = 0;
  for (const tab of tabs) {
    if (!isSavableUrl(tabUrl(tab))) {
      skipped += 1;
      continue;
    }
    const list = byWindow.get(tab.windowId) ?? [];
    list.push(tab);
    byWindow.set(tab.windowId, list);
  }
  const windows: SavedWindow[] = [];
  let saved = 0;
  for (const list of byWindow.values()) {
    list.sort((a, b) => a.index - b.index);
    const savedGroups = new Map<number, SavedGroup>();
    const savedTabs: SavedTab[] = list.map((tab) => {
      const live = tab.groupId >= 0 ? groupById.get(tab.groupId) : undefined;
      let group: SavedGroup | undefined;
      if (live) {
        group = savedGroups.get(live.id);
        if (!group) {
          group = { id: newId(), title: live.title ?? '', color: toColor(live.color), collapsed: live.collapsed };
          savedGroups.set(live.id, group);
        }
      }
      const url = tabUrl(tab);
      return {
        id: newId(),
        url,
        title: tab.title?.trim() || url,
        ...(tab.favIconUrl && /^https?:|^data:image\//i.test(tab.favIconUrl) ? { favIconUrl: tab.favIconUrl } : {}),
        pinned: tab.pinned,
        ...(group ? { groupId: group.id } : {}),
      };
    });
    saved += savedTabs.length;
    windows.push({ id: newId(), tabs: savedTabs, groups: [...savedGroups.values()] });
  }
  return { windows, saved, skipped };
}

export function countTabs(workspace: Pick<Workspace, 'windows'>): number {
  return workspace.windows.reduce((sum, w) => sum + w.tabs.length, 0);
}

export function countGroups(workspace: Pick<Workspace, 'windows'>): number {
  return workspace.windows.reduce((sum, w) => sum + w.groups.length, 0);
}

export function allTabs(workspace: Pick<Workspace, 'windows'>): SavedTab[] {
  return workspace.windows.flatMap((w) => w.tabs);
}

/** Removes one saved page, then drops groups and windows left empty. */
export function withoutTab(workspace: Workspace, tabId: string): Workspace {
  const windows = workspace.windows
    .map((w) => {
      const tabs = w.tabs.filter((t) => t.id !== tabId);
      const used = new Set(tabs.map((t) => t.groupId));
      return { ...w, tabs, groups: w.groups.filter((g) => used.has(g.id)) };
    })
    .filter((w) => w.tabs.length > 0);
  return { ...workspace, windows };
}

export interface RestorePlanWindow {
  tabs: SavedTab[];
  groups: SavedGroup[];
}

/**
 * Decides which saved pages to open. With `skipOpen`, a page whose exact URL is
 * already open is left alone, and each open tab only accounts for one saved page.
 */
export function planRestore(
  workspace: Workspace,
  openUrls: string[],
  skipOpen: boolean,
): { windows: RestorePlanWindow[]; skipped: number } {
  const available = new Map<string, number>();
  if (skipOpen) for (const url of openUrls) available.set(url, (available.get(url) ?? 0) + 1);
  let skipped = 0;
  const windows: RestorePlanWindow[] = [];
  for (const saved of workspace.windows) {
    const tabs = saved.tabs.filter((tab) => {
      const left = available.get(tab.url) ?? 0;
      if (left > 0) {
        available.set(tab.url, left - 1);
        skipped += 1;
        return false;
      }
      return true;
    });
    if (tabs.length) windows.push({ tabs, groups: saved.groups });
  }
  return { windows, skipped };
}

/** A sensible default name: the tab group's title if there is just one, else the busiest site. */
export function suggestName(tabs: LiveTab[], groups: LiveGroup[]): string {
  const savable = tabs.filter((t) => isSavableUrl(tabUrl(t)));
  const titled = groups.filter((g) => g.title && savable.some((t) => t.groupId === g.id));
  if (titled.length === 1) return cleanName(titled[0]!.title);
  const counts = new Map<string, number>();
  for (const tab of savable) {
    const host = hostname(tabUrl(tab));
    if (host) counts.set(host, (counts.get(host) ?? 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top) return '';
  const others = counts.size - 1;
  return others > 0 ? `${top[0]} + ${others} more` : top[0];
}

export function uniqueName(name: string, taken: string[]): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name.slice(0, MAX_NAME - 5)} (${i})`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function exportWorkspaces(workspaces: Workspace[], now: number): string {
  return JSON.stringify({ format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now, workspaces }, null, 2);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Validates a backup file and rebuilds every workspace from known fields only,
 * with fresh IDs. Anything unexpected is rejected or dropped; nothing is trusted.
 */
export function parseImport(json: string, newId: () => string, now: number): Workspace[] {
  if (json.length > MAX_IMPORT_BYTES) throw new Error('That file is larger than 5 MB.');
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('That file is not valid JSON.');
  }
  const root = asRecord(data);
  if (!root || root.format !== EXPORT_FORMAT || !Array.isArray(root.workspaces)) {
    throw new Error('That file is not a SmartFlow backup.');
  }
  if (typeof root.version !== 'number' || root.version > EXPORT_VERSION) {
    throw new Error('That backup was made by a newer version of SmartFlow.');
  }
  if (root.workspaces.length > MAX_IMPORT_WORKSPACES) throw new Error('That backup has too many workspaces.');

  const result: Workspace[] = [];
  for (const item of root.workspaces) {
    const raw = asRecord(item);
    if (!raw || !Array.isArray(raw.windows)) continue;
    const windows: SavedWindow[] = [];
    let total = 0;
    for (const w of raw.windows) {
      const rawWindow = asRecord(w);
      if (!rawWindow || !Array.isArray(rawWindow.tabs)) continue;
      const groupIds = new Map<string, string>();
      const groups: SavedGroup[] = [];
      for (const g of Array.isArray(rawWindow.groups) ? rawWindow.groups : []) {
        const rawGroup = asRecord(g);
        if (!rawGroup || typeof rawGroup.id !== 'string') continue;
        const id = newId();
        groupIds.set(rawGroup.id, id);
        groups.push({
          id,
          title: cleanName(rawGroup.title),
          color: toColor(String(rawGroup.color)),
          collapsed: rawGroup.collapsed === true,
        });
      }
      const tabs: SavedTab[] = [];
      for (const t of rawWindow.tabs) {
        const rawTab = asRecord(t);
        if (!rawTab || typeof rawTab.url !== 'string' || !isSavableUrl(rawTab.url) || rawTab.url.length > 4096) continue;
        const groupId = typeof rawTab.groupId === 'string' ? groupIds.get(rawTab.groupId) : undefined;
        const icon = typeof rawTab.favIconUrl === 'string' && /^https?:\/\//i.test(rawTab.favIconUrl) ? rawTab.favIconUrl : '';
        tabs.push({
          id: newId(),
          url: rawTab.url,
          title: (typeof rawTab.title === 'string' && rawTab.title.trim().slice(0, 300)) || rawTab.url,
          ...(icon ? { favIconUrl: icon.slice(0, 2048) } : {}),
          pinned: rawTab.pinned === true,
          ...(groupId ? { groupId } : {}),
        });
      }
      if (!tabs.length) continue;
      total += tabs.length;
      const used = new Set(tabs.map((t) => t.groupId));
      windows.push({ id: newId(), tabs, groups: groups.filter((g) => used.has(g.id)) });
    }
    if (!windows.length) continue;
    if (total > MAX_IMPORT_TABS) throw new Error('A workspace in that backup has too many pages.');
    const created = typeof raw.createdAt === 'number' && raw.createdAt > 0 && raw.createdAt <= now ? raw.createdAt : now;
    result.push({
      id: newId(),
      name: cleanName(raw.name) || 'Imported workspace',
      description: typeof raw.description === 'string' ? raw.description.slice(0, MAX_DESCRIPTION) : '',
      createdAt: created,
      updatedAt: now,
      windows,
    });
  }
  if (!result.length) throw new Error('That backup has no workspaces with web pages.');
  return result;
}
