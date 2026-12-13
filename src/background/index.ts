import { clearFlowData, initFlow, flowNote } from '../flow/agent';
import { endsAt, formatDuration, isOverdue, pause, remainingMs, resume, toRecord } from '../shared/focus';
import { clampMinutes, KEYS, LAST_RESTORE_KEY, normalizeSettings, readStore, write } from '../shared/storage';
import type { Reply, Request } from '../shared/rpc';
import type {
  Api,
  ApiName,
  FocusSession,
  LastRestore,
  RestoreResult,
  SaveScope,
  SessionRecord,
  Workspace,
} from '../shared/types';
import {
  buildSnapshot,
  cleanName,
  MAX_DESCRIPTION,
  parseImport,
  planRestore,
  tabUrl,
  TRASH_DAYS,
  uniqueName,
  withoutTab,
} from '../shared/workspace';

const FOCUS_ALARM = 'sf.focus.end';
const TICK_ALARM = 'sf.focus.tick';
const PURGE_ALARM = 'sf.trash.purge';
const DONE_NOTIFICATION = 'sf.focus.done';
const MAX_HISTORY = 2000;
const IDLE_SECONDS = 300;
const DAY_MS = 24 * 60 * 60 * 1000;

const newId = () => crypto.randomUUID();
const report = (error: unknown) => console.error('SmartFlow:', error);

// ---- Workspaces ------------------------------------------------------------

async function capture(scope: SaveScope, windowId?: number, tabIds?: number[]) {
  let tabs: chrome.tabs.Tab[];
  if (scope === 'window') {
    const id = windowId ?? (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
    tabs = await chrome.tabs.query({ windowId: id });
  } else {
    tabs = await chrome.tabs.query({ windowType: 'normal' });
    if (scope === 'tabs') {
      const wanted = new Set(tabIds ?? []);
      tabs = tabs.filter((t) => t.id !== undefined && wanted.has(t.id));
    }
  }
  const groups = await chrome.tabGroups.query({});
  const snapshot = buildSnapshot(tabs, groups, newId);
  if (!snapshot.saved) {
    throw new Error('There are no web pages to save here. Browser pages such as chrome:// cannot be saved.');
  }
  return snapshot;
}

async function findWorkspace(id: string): Promise<{ all: Workspace[]; index: number; workspace: Workspace }> {
  const { workspaces: all } = await readStore();
  const index = all.findIndex((w) => w.id === id);
  const workspace = all[index];
  if (!workspace) throw new Error('That workspace no longer exists.');
  return { all, index, workspace };
}

async function replaceWorkspace(all: Workspace[], index: number, next: Workspace): Promise<Workspace> {
  const copy = [...all];
  copy[index] = next;
  await write('workspaces', copy);
  return next;
}

async function purgeTrash(): Promise<void> {
  const { trash } = await readStore();
  const cutoff = Date.now() - TRASH_DAYS * DAY_MS;
  const kept = trash.filter((t) => t.deletedAt > cutoff);
  if (kept.length !== trash.length) await write('trash', kept);
}

async function restore(payload: Api['workspace.restore']['req']): Promise<RestoreResult> {
  const { all, index, workspace } = await findWorkspace(payload.id);
  const { settings } = await readStore();
  const target = payload.target ?? settings.restoreTarget;
  const skipOpen = payload.skipOpenTabs ?? settings.skipOpenTabs;
  const openUrls = skipOpen ? (await chrome.tabs.query({})).map(tabUrl) : [];
  const plan = planRestore(workspace, openUrls, skipOpen);

  const failed: RestoreResult['failed'] = [];
  const openedIds: number[] = [];
  let currentWindowId = payload.windowId;
  if (target === 'current-window' && currentWindowId === undefined) {
    currentWindowId = (await chrome.windows.getLastFocused({ windowTypes: ['normal'] })).id;
  }

  for (const [position, planned] of plan.windows.entries()) {
    let windowId = target === 'current-window' ? currentWindowId : undefined;
    const tabIdBySaved = new Map<string, number>();
    for (const saved of planned.tabs) {
      try {
        let tabId: number | undefined;
        if (windowId === undefined) {
          const created = await chrome.windows.create({ url: saved.url, focused: position === 0 });
          windowId = created?.id;
          tabId = created?.tabs?.[0]?.id;
          if (tabId !== undefined && saved.pinned) await chrome.tabs.update(tabId, { pinned: true });
        } else {
          tabId = (await chrome.tabs.create({ windowId, url: saved.url, pinned: saved.pinned, active: false })).id;
        }
        if (tabId === undefined) throw new Error('Chrome did not open the page.');
        tabIdBySaved.set(saved.id, tabId);
        openedIds.push(tabId);
      } catch (error) {
        failed.push({ url: saved.url, error: error instanceof Error ? error.message : String(error) });
      }
    }
    if (windowId === undefined) continue;
    for (const group of planned.groups) {
      const tabIds = planned.tabs
        .filter((t) => t.groupId === group.id)
        .map((t) => tabIdBySaved.get(t.id))
        .filter((id): id is number => id !== undefined);
      if (!tabIds.length) continue;
      try {
        const groupId = await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]], createProperties: { windowId } });
        await chrome.tabGroups.update(groupId, { title: group.title, color: group.color, collapsed: group.collapsed });
      } catch (error) {
        report(error); // The pages are open; only their grouping was lost.
      }
    }
  }

  const result: RestoreResult = {
    workspaceId: workspace.id,
    name: workspace.name,
    opened: openedIds.length,
    skipped: plan.skipped,
    failed,
  };
  await replaceWorkspace(all, index, { ...workspace, lastOpenedAt: Date.now() });
  const last: LastRestore = { ...result, at: Date.now(), tabIds: openedIds };
  await chrome.storage.session.set({ [LAST_RESTORE_KEY]: last });
  return result;
}

// ---- Focus sessions --------------------------------------------------------

async function updateBadge(session: FocusSession | null): Promise<void> {
  if (!session) {
    await chrome.action.setBadgeText({ text: '' });
    return;
  }
  const paused = !!session.pausedAt;
  const minutes = Math.ceil(remainingMs(session, Date.now()) / 60000);
  await chrome.action.setBadgeBackgroundColor({ color: paused ? '#6B7785' : '#0F7B8A' });
  await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
  await chrome.action.setBadgeText({ text: paused ? 'II' : `${minutes}m` });
}

/** Persists the session and brings alarms and the toolbar badge in line with it. */
async function setSession(session: FocusSession | null): Promise<void> {
  await write('session', session);
  await chrome.alarms.clear(FOCUS_ALARM);
  await chrome.alarms.clear(TICK_ALARM);
  const end = session ? endsAt(session) : null;
  if (session && end !== null) {
    const now = Date.now();
    await chrome.alarms.create(FOCUS_ALARM, { when: Math.max(end, now + 250) });
    // Tick just after each whole minute of remaining time so the badge stays exact.
    const untilNextMinute = remainingMs(session, now) % 60000 || 60000;
    await chrome.alarms.create(TICK_ALARM, { when: now + untilNextMinute + 500, periodInMinutes: 1 });
  }
  await updateBadge(session);
}

async function finish(session: FocusSession): Promise<SessionRecord | null> {
  const record = toRecord(session, Date.now());
  const store = await readStore();
  // A session abandoned in its first minute is not worth a history entry.
  const keep = record.completed || record.focusedMs >= 60000;
  if (keep && !store.history.some((h) => h.id === record.id)) {
    await write('history', [record, ...store.history].slice(0, MAX_HISTORY));
  }
  await setSession(null);
  if (record.completed) {
    flowNote(`Focus session complete: ${formatDuration(record.focusedMs)}${record.label ? ` on “${record.label}”` : ''}.`);
  }
  if (record.completed && store.settings.notifications) {
    const minutes = Math.round(record.plannedMs / 60000);
    await chrome.notifications
      .create(DONE_NOTIFICATION, {
        type: 'basic',
        iconUrl: chrome.runtime.getURL('icons/icon-128.png'),
        title: 'Focus session complete',
        message: `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} of focused work${record.label ? ` on “${record.label}”` : ''}. Time for a break.`,
      })
      .catch(report);
  }
  return keep ? record : null;
}

/** Called whenever the worker wakes: closes out a session that ended while it was asleep. */
async function reconcile(): Promise<void> {
  const { session } = await readStore();
  if (session && isOverdue(session, Date.now())) await finish(session);
  else await setSession(session);
}

// ---- Commands --------------------------------------------------------------

const handlers: { [K in ApiName]: (payload: Api[K]['req']) => Promise<Api[K]['res']> } = {
  async 'workspace.save'({ name, description, scope, windowId, tabIds }) {
    const clean = cleanName(name);
    if (!clean) throw new Error('Give the workspace a name.');
    const snapshot = await capture(scope, windowId, tabIds);
    const { workspaces } = await readStore();
    const now = Date.now();
    const workspace: Workspace = {
      id: newId(),
      name: clean,
      description: (description ?? '').slice(0, MAX_DESCRIPTION),
      createdAt: now,
      updatedAt: now,
      windows: snapshot.windows,
    };
    await write('workspaces', [workspace, ...workspaces]);
    return workspace;
  },

  async 'workspace.edit'({ id, name, description }) {
    const { all, index, workspace } = await findWorkspace(id);
    const next = { ...workspace, updatedAt: Date.now() };
    if (name !== undefined) {
      const clean = cleanName(name);
      if (!clean) throw new Error('A workspace needs a name.');
      next.name = clean;
    }
    if (description !== undefined) next.description = description.slice(0, MAX_DESCRIPTION);
    return replaceWorkspace(all, index, next);
  },

  async 'workspace.refresh'({ id, scope, windowId }) {
    const { all, index, workspace } = await findWorkspace(id);
    const snapshot = await capture(scope, windowId);
    return replaceWorkspace(all, index, { ...workspace, windows: snapshot.windows, updatedAt: Date.now() });
  },

  async 'workspace.removeTab'({ id, tabId }) {
    const { all, index, workspace } = await findWorkspace(id);
    const next = withoutTab(workspace, tabId);
    if (!next.windows.length) throw new Error('A workspace needs at least one page. Delete the workspace instead.');
    return replaceWorkspace(all, index, { ...next, updatedAt: Date.now() });
  },

  async 'workspace.duplicate'({ id }) {
    const { all, workspace } = await findWorkspace(id);
    const now = Date.now();
    // Round-tripping through the importer gives the copy fresh IDs throughout.
    const [copy] = parseImport(
      JSON.stringify({ format: 'smartflow-workspaces', version: 1, workspaces: [workspace] }),
      newId,
      now,
    );
    if (!copy) throw new Error('That workspace could not be copied.');
    copy.name = uniqueName(`${workspace.name} copy`, all.map((w) => w.name));
    copy.createdAt = now;
    await write('workspaces', [copy, ...all]);
    return copy;
  },

  async 'workspace.delete'({ id }) {
    const { all, workspace } = await findWorkspace(id);
    const { trash } = await readStore();
    await write('trash', [{ workspace, deletedAt: Date.now() }, ...trash]);
    await write('workspaces', all.filter((w) => w.id !== id));
    await purgeTrash();
    return null;
  },

  async 'workspace.recover'({ id }) {
    const { workspaces, trash } = await readStore();
    const entry = trash.find((t) => t.workspace.id === id);
    if (!entry) throw new Error('That workspace is no longer in Recently deleted.');
    const workspace = { ...entry.workspace, name: uniqueName(entry.workspace.name, workspaces.map((w) => w.name)) };
    await write('workspaces', [workspace, ...workspaces]);
    await write('trash', trash.filter((t) => t !== entry));
    return workspace;
  },

  async 'workspace.purge'({ id }) {
    const { trash } = await readStore();
    await write('trash', trash.filter((t) => t.workspace.id !== id));
    return null;
  },

  'workspace.restore': restore,

  async 'workspace.undoRestore'() {
    const stored = await chrome.storage.session.get(LAST_RESTORE_KEY);
    const last = stored[LAST_RESTORE_KEY] as LastRestore | undefined;
    if (!last) return { closed: 0 };
    let closed = 0;
    for (const tabId of last.tabIds) {
      try {
        await chrome.tabs.remove(tabId);
        closed += 1;
      } catch {
        // Already closed by the user.
      }
    }
    await chrome.storage.session.remove(LAST_RESTORE_KEY);
    return { closed };
  },

  async 'workspace.import'({ json }) {
    const { workspaces } = await readStore();
    const imported = parseImport(json, newId, Date.now());
    const names = workspaces.map((w) => w.name);
    for (const workspace of imported) {
      workspace.name = uniqueName(workspace.name, names);
      names.push(workspace.name);
    }
    await write('workspaces', [...imported, ...workspaces]);
    return { imported: imported.length };
  },

  async 'focus.start'({ minutes, label }) {
    const { session: existing } = await readStore();
    if (existing) throw new Error('A focus session is already running.');
    const session: FocusSession = {
      id: newId(),
      label: cleanName(label),
      startedAt: Date.now(),
      durationMs: clampMinutes(minutes) * 60000,
      pausedTotalMs: 0,
    };
    await setSession(session);
    return session;
  },

  async 'focus.pause'() {
    const { session } = await readStore();
    if (!session) return null;
    const next = pause(session, Date.now(), 'manual');
    await setSession(next);
    return next;
  },

  async 'focus.resume'() {
    const { session } = await readStore();
    if (!session) return null;
    const next = resume(session, Date.now());
    await setSession(next);
    return next;
  },

  async 'focus.end'() {
    const { session } = await readStore();
    return session ? finish(session) : null;
  },

  async 'history.delete'({ id }) {
    const { history } = await readStore();
    await write('history', history.filter((h) => h.id !== id));
    return null;
  },

  async 'history.clear'() {
    await write('history', []);
    return null;
  },

  async 'settings.update'(patch) {
    const { settings } = await readStore();
    const next = normalizeSettings({ ...settings, ...patch });
    await write('settings', next);
    return next;
  },

  async 'data.clear'() {
    await setSession(null);
    await chrome.storage.local.remove(Object.values(KEYS));
    await chrome.storage.session.remove(LAST_RESTORE_KEY);
    await clearFlowData();
    return null;
  },
};

// Everything that changes state runs one at a time, so two views can never interleave writes.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task);
  queue = run.catch(() => undefined);
  return run;
}

// Listeners are registered synchronously so events that wake the worker are never missed.
chrome.runtime.onMessage.addListener((message: Request | undefined, sender, respond: (reply: Reply) => void) => {
  if (sender.id !== chrome.runtime.id || !message || typeof message.sf !== 'string' || !(message.sf in handlers)) {
    return false;
  }
  const handler = handlers[message.sf] as (payload: unknown) => Promise<Api[ApiName]['res']>;
  enqueue(() => handler(message.payload ?? {})).then(
    (value) => respond({ ok: true, value }),
    (error: unknown) => respond({ ok: false, error: error instanceof Error ? error.message : String(error) }),
  );
  return true;
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === FOCUS_ALARM) enqueue(reconcile).catch(report);
  else if (alarm.name === TICK_ALARM) readStore().then((s) => updateBadge(s.session)).catch(report);
  else if (alarm.name === PURGE_ALARM) enqueue(purgeTrash).catch(report);
});

chrome.idle.onStateChanged.addListener((state) => {
  enqueue(async () => {
    const { session, settings } = await readStore();
    if (!session) return;
    if (state === 'active') {
      if (session.pauseReason === 'idle') await setSession(resume(session, Date.now()));
    } else if (settings.pauseWhenIdle && !session.pausedAt) {
      await setSession(pause(session, Date.now(), 'idle'));
    }
  }).catch(report);
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-flow') {
    // Must be called directly in the shortcut's event for Chrome to allow opening the panel.
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(report);
    return;
  }
  if (command !== 'toggle-focus') return;
  enqueue(async () => {
    const { session, settings } = await readStore();
    if (!session) await handlers['focus.start']({ minutes: settings.focusMinutes });
    else if (session.pausedAt) await handlers['focus.resume']({});
    else await handlers['focus.pause']({});
  }).catch(report);
});

chrome.notifications.onClicked.addListener((id) => {
  if (id !== DONE_NOTIFICATION) return;
  chrome.notifications.clear(id).catch(report);
  chrome.tabs.create({ url: chrome.runtime.getURL('manager.html#/focus') }).catch(report);
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('manager.html#/welcome') }).catch(report);
});

// Flow's tools run SmartFlow commands through the same queue as the popup and manager.
initFlow((name, payload) => enqueue(() => handlers[name](payload)));

chrome.idle.setDetectionInterval(IDLE_SECONDS);
chrome.alarms
  .get(PURGE_ALARM)
  .then((existing) => {
    if (!existing) return chrome.alarms.create(PURGE_ALARM, { periodInMinutes: 24 * 60, delayInMinutes: 1 });
  })
  .catch(report);
enqueue(reconcile).catch(report);
