import { useCallback, useEffect, useRef, useState } from 'react';
import { KEYS, LAST_RESTORE_KEY, readStore } from '../shared/storage';
import type { LastRestore, Store, Theme } from '../shared/types';

/** Everything SmartFlow has stored, kept current as the background worker writes changes. */
export function useStore(): Store | null {
  const [store, setStore] = useState<Store | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () => readStore().then((s) => alive && setStore(s));
    const keys = new Set(Object.values(KEYS));
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && Object.keys(changes).some((k) => keys.has(k))) void load();
    };
    void load();
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return store;
}

const UNDO_WINDOW_MS = 5 * 60 * 1000;

/** The most recent restore, while it is still fresh enough to undo. */
export function useLastRestore(): LastRestore | null {
  const [last, setLast] = useState<LastRestore | null>(null);
  useEffect(() => {
    let alive = true;
    const accept = (value: unknown) => {
      const v = value as LastRestore | undefined;
      if (alive) setLast(v && Date.now() - v.at < UNDO_WINDOW_MS ? v : null);
    };
    chrome.storage.session.get(LAST_RESTORE_KEY).then((s) => accept(s[LAST_RESTORE_KEY]));
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && changes[LAST_RESTORE_KEY]) accept(changes[LAST_RESTORE_KEY].newValue);
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => {
      alive = false;
      chrome.storage.onChanged.removeListener(onChange);
    };
  }, []);
  return last;
}

export interface LiveTabs {
  tabs: chrome.tabs.Tab[];
  groups: chrome.tabGroups.TabGroup[];
  /** The window this SmartFlow view belongs to. */
  windowId: number;
}

/** Open tabs and tab groups in every normal window, refreshed as the browser changes. */
export function useLiveTabs(): LiveTabs | null {
  const [live, setLive] = useState<LiveTabs | null>(null);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      const [tabs, groups, current] = await Promise.all([
        chrome.tabs.query({ windowType: 'normal' }),
        chrome.tabGroups.query({}),
        chrome.windows.getCurrent(),
      ]);
      if (alive) setLive({ tabs, groups, windowId: current.id ?? chrome.windows.WINDOW_ID_NONE });
    };
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load().catch(() => undefined), 60);
    };
    void load();
    const events = [
      chrome.tabs.onCreated,
      chrome.tabs.onRemoved,
      chrome.tabs.onUpdated,
      chrome.tabs.onMoved,
      chrome.tabs.onAttached,
      chrome.tabs.onDetached,
      chrome.tabs.onActivated,
      chrome.tabGroups.onCreated,
      chrome.tabGroups.onRemoved,
      chrome.tabGroups.onUpdated,
    ] as { addListener(cb: () => void): void; removeListener(cb: () => void): void }[];
    for (const event of events) event.addListener(refresh);
    return () => {
      alive = false;
      clearTimeout(timer);
      for (const event of events) event.removeListener(refresh);
    };
  }, []);
  return live;
}

/** The current time, updated every second while `active`. */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

export function useTheme(theme: Theme | undefined): void {
  useEffect(() => {
    if (!theme || theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);
}

/** The part of the URL after `#`, e.g. `/workspaces/abc`. */
export function useHashRoute(fallback = '/workspaces'): string {
  const read = () => window.location.hash.replace(/^#/, '') || fallback;
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return route;
}

export interface Action<A extends unknown[]> {
  run: (...args: A) => Promise<boolean>;
  busy: boolean;
  error: string;
  clearError: () => void;
}

/** Wraps an async operation with busy and error state. `run` resolves to whether it succeeded. */
export function useAction<A extends unknown[]>(fn: (...args: A) => Promise<unknown>): Action<A> {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(fn);
  latest.current = fn;
  const run = useCallback(async (...args: A) => {
    setBusy(true);
    setError('');
    try {
      await latest.current(...args);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }, []);
  return { run, busy, error, clearError: useCallback(() => setError(''), []) };
}
