export const GROUP_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'] as const;
export type GroupColor = (typeof GROUP_COLORS)[number];

/** A page stored in a workspace. IDs are our own; Chrome's tab IDs do not survive a restart. */
export interface SavedTab {
  id: string;
  url: string;
  title: string;
  favIconUrl?: string;
  pinned: boolean;
  groupId?: string;
}

export interface SavedGroup {
  id: string;
  title: string;
  color: GroupColor;
  collapsed: boolean;
}

export interface SavedWindow {
  id: string;
  tabs: SavedTab[];
  groups: SavedGroup[];
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt?: number;
  windows: SavedWindow[];
}

export interface TrashedWorkspace {
  workspace: Workspace;
  deletedAt: number;
}

/** The running focus session. All timing derives from these timestamps, never from a ticking counter. */
export interface FocusSession {
  id: string;
  label: string;
  startedAt: number;
  durationMs: number;
  /** Set while paused. */
  pausedAt?: number;
  pauseReason?: 'manual' | 'idle';
  /** Total time spent paused before the current pause. */
  pausedTotalMs: number;
}

export interface SessionRecord {
  id: string;
  label: string;
  startedAt: number;
  endedAt: number;
  plannedMs: number;
  focusedMs: number;
  completed: boolean;
}

export type Theme = 'system' | 'light' | 'dark';
export type RestoreTarget = 'new-window' | 'current-window';

export interface Settings {
  theme: Theme;
  focusMinutes: number;
  notifications: boolean;
  pauseWhenIdle: boolean;
  restoreTarget: RestoreTarget;
  skipOpenTabs: boolean;
}

export interface Store {
  workspaces: Workspace[];
  trash: TrashedWorkspace[];
  session: FocusSession | null;
  history: SessionRecord[];
  settings: Settings;
}

export interface RestoreResult {
  workspaceId: string;
  name: string;
  opened: number;
  skipped: number;
  failed: { url: string; error: string }[];
}

/** Kept in session storage so any open SmartFlow view can offer to undo the last restore. */
export interface LastRestore extends RestoreResult {
  at: number;
  tabIds: number[];
}

export type SaveScope = 'window' | 'all' | 'tabs';

/** Every request the UI can make of the background worker, with its payload and reply. */
export interface Api {
  'workspace.save': {
    req: { name: string; description?: string; scope: SaveScope; windowId?: number; tabIds?: number[] };
    res: Workspace;
  };
  'workspace.edit': { req: { id: string; name?: string; description?: string }; res: Workspace };
  'workspace.refresh': { req: { id: string; scope: SaveScope; windowId?: number }; res: Workspace };
  'workspace.removeTab': { req: { id: string; tabId: string }; res: Workspace };
  'workspace.duplicate': { req: { id: string }; res: Workspace };
  'workspace.delete': { req: { id: string }; res: null };
  'workspace.recover': { req: { id: string }; res: Workspace };
  'workspace.purge': { req: { id: string }; res: null };
  'workspace.restore': {
    req: { id: string; target?: RestoreTarget; skipOpenTabs?: boolean; windowId?: number };
    res: RestoreResult;
  };
  'workspace.undoRestore': { req: Record<string, never>; res: { closed: number } };
  'workspace.import': { req: { json: string }; res: { imported: number } };
  'focus.start': { req: { minutes: number; label?: string }; res: FocusSession };
  'focus.pause': { req: Record<string, never>; res: FocusSession | null };
  'focus.resume': { req: Record<string, never>; res: FocusSession | null };
  'focus.end': { req: Record<string, never>; res: SessionRecord | null };
  'history.delete': { req: { id: string }; res: null };
  'history.clear': { req: Record<string, never>; res: null };
  'settings.update': { req: Partial<Settings>; res: Settings };
  'data.clear': { req: Record<string, never>; res: null };
}

export type ApiName = keyof Api;
