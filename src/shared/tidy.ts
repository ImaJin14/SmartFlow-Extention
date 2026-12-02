import { hostname, isSavableUrl, tabUrl } from './workspace';
import type { LiveTab } from './workspace';

export interface DomainSuggestion {
  host: string;
  /** A short group title taken from the host, e.g. "github". */
  title: string;
  tabIds: number[];
}

/**
 * Suggests grouping loose tabs that share a site. Pinned and already-grouped
 * tabs are left alone, and tabs are only grouped within their own window.
 */
export function domainSuggestions(tabs: LiveTab[], minTabs = 3): DomainSuggestion[] {
  const buckets = new Map<string, { host: string; tabIds: number[] }>();
  for (const tab of tabs) {
    const url = tabUrl(tab);
    if (tab.id === undefined || tab.pinned || tab.groupId >= 0 || !isSavableUrl(url)) continue;
    const host = hostname(url);
    if (!host) continue;
    const key = `${tab.windowId}:${host}`;
    const bucket = buckets.get(key) ?? { host, tabIds: [] };
    bucket.tabIds.push(tab.id);
    buckets.set(key, bucket);
  }
  return [...buckets.values()]
    .filter((b) => b.tabIds.length >= minTabs)
    .sort((a, b) => b.tabIds.length - a.tabIds.length)
    .map((b) => ({ host: b.host, title: siteName(b.host), tabIds: b.tabIds }));
}

const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'ac', 'gov', 'edu']);

/** The recognisable part of a host: github.com → github, bbc.co.uk → bbc. IP addresses stay whole. */
export function siteName(host: string): string {
  const labels = host.split('.');
  if (labels.length < 2 || /^[\d.:]+$/.test(host)) return host;
  labels.pop();
  if (labels.length > 1 && SECOND_LEVEL.has(labels[labels.length - 1]!)) labels.pop();
  return labels[labels.length - 1] || host;
}

/**
 * Tabs that repeat an earlier tab's exact URL. The first copy, and any copy that
 * is active or pinned, is kept, so closing the result never removes the page in view.
 */
export function duplicateTabIds(tabs: LiveTab[], activeIds: Set<number> = new Set()): number[] {
  const seen = new Map<string, boolean>();
  const duplicates: number[] = [];
  const ordered = [...tabs].sort((a, b) => {
    const keepA = a.pinned || (a.id !== undefined && activeIds.has(a.id)) ? 0 : 1;
    const keepB = b.pinned || (b.id !== undefined && activeIds.has(b.id)) ? 0 : 1;
    return keepA - keepB || a.windowId - b.windowId || a.index - b.index;
  });
  for (const tab of ordered) {
    const url = tabUrl(tab);
    if (tab.id === undefined || !isSavableUrl(url)) continue;
    if (!seen.has(url)) {
      seen.set(url, true);
      continue;
    }
    if (tab.pinned || activeIds.has(tab.id)) continue;
    duplicates.push(tab.id);
  }
  return duplicates;
}
