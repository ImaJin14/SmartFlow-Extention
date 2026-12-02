import type { Settings, Store } from './types';

export const KEYS: { [K in keyof Store]: string } = {
  workspaces: 'sf.workspaces',
  trash: 'sf.trash',
  session: 'sf.session',
  history: 'sf.history',
  settings: 'sf.settings',
};
export const LAST_RESTORE_KEY = 'sf.lastRestore';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  focusMinutes: 25,
  notifications: true,
  pauseWhenIdle: true,
  restoreTarget: 'new-window',
  skipOpenTabs: true,
};

export const MIN_FOCUS_MINUTES = 1;
export const MAX_FOCUS_MINUTES = 480;

export function clampMinutes(value: unknown, fallback = DEFAULT_SETTINGS.focusMinutes): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, n));
}

/** Accepts anything found in storage and returns a complete, valid settings object. */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Settings>;
  return {
    theme: r.theme === 'light' || r.theme === 'dark' ? r.theme : 'system',
    focusMinutes: clampMinutes(r.focusMinutes),
    notifications: typeof r.notifications === 'boolean' ? r.notifications : DEFAULT_SETTINGS.notifications,
    pauseWhenIdle: typeof r.pauseWhenIdle === 'boolean' ? r.pauseWhenIdle : DEFAULT_SETTINGS.pauseWhenIdle,
    restoreTarget: r.restoreTarget === 'current-window' ? 'current-window' : 'new-window',
    skipOpenTabs: typeof r.skipOpenTabs === 'boolean' ? r.skipOpenTabs : DEFAULT_SETTINGS.skipOpenTabs,
  };
}

export function storeFromRaw(raw: Record<string, unknown>): Store {
  return {
    workspaces: Array.isArray(raw[KEYS.workspaces]) ? (raw[KEYS.workspaces] as Store['workspaces']) : [],
    trash: Array.isArray(raw[KEYS.trash]) ? (raw[KEYS.trash] as Store['trash']) : [],
    session: (raw[KEYS.session] as Store['session']) ?? null,
    history: Array.isArray(raw[KEYS.history]) ? (raw[KEYS.history] as Store['history']) : [],
    settings: normalizeSettings(raw[KEYS.settings]),
  };
}

export async function readStore(): Promise<Store> {
  return storeFromRaw(await chrome.storage.local.get(Object.values(KEYS)));
}

export async function write<K extends keyof Store>(key: K, value: Store[K]): Promise<void> {
  await chrome.storage.local.set({ [KEYS[key]]: value });
}
