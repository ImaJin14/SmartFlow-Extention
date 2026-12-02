import type { GroupColor } from '../shared/types';

/** Browser actions the UI performs directly. They change tabs, not SmartFlow's stored data. */

export async function activateTab(tab: Pick<chrome.tabs.Tab, 'id' | 'windowId'>): Promise<void> {
  if (tab.id === undefined) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

export async function closeTabs(tabIds: number[]): Promise<void> {
  if (tabIds.length) await chrome.tabs.remove(tabIds);
}

export async function groupTabs(tabIds: number[], title: string, color: GroupColor, windowId?: number): Promise<void> {
  if (!tabIds.length) return;
  const groupId = await chrome.tabs.group({
    tabIds: tabIds as [number, ...number[]],
    ...(windowId !== undefined ? { createProperties: { windowId } } : {}),
  });
  await chrome.tabGroups.update(groupId, { title, color });
}

/** Opens the full-page manager at `path`, reusing its tab if one is already open. */
export async function openManager(path = '/workspaces'): Promise<void> {
  const base = chrome.runtime.getURL('manager.html');
  const url = `${base}#${path}`;
  const [existing] = await chrome.tabs.query({ url: `${base}*` });
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true, url });
    await chrome.windows.update(existing.windowId, { focused: true });
  } else {
    await chrome.tabs.create({ url });
  }
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
