import type { FocusSession, SessionRecord } from './types';

/** Time spent paused so far, including a pause that is still in progress. */
export function pausedMs(session: FocusSession, now: number): number {
  return session.pausedTotalMs + (session.pausedAt ? Math.max(0, now - session.pausedAt) : 0);
}

/** Focused time so far, never more than the planned duration. */
export function focusedMs(session: FocusSession, now: number): number {
  return Math.min(session.durationMs, Math.max(0, now - session.startedAt - pausedMs(session, now)));
}

export function remainingMs(session: FocusSession, now: number): number {
  return session.durationMs - focusedMs(session, now);
}

/** When a running session will finish. A paused session has no end time. */
export function endsAt(session: FocusSession): number | null {
  return session.pausedAt ? null : session.startedAt + session.durationMs + session.pausedTotalMs;
}

export function isOverdue(session: FocusSession, now: number): boolean {
  const end = endsAt(session);
  return end !== null && now >= end;
}

export function pause(session: FocusSession, now: number, reason: 'manual' | 'idle'): FocusSession {
  if (session.pausedAt) return session;
  return { ...session, pausedAt: now, pauseReason: reason };
}

export function resume(session: FocusSession, now: number): FocusSession {
  if (!session.pausedAt) return session;
  const { pausedAt, pauseReason: _reason, ...rest } = session;
  return { ...rest, pausedTotalMs: session.pausedTotalMs + Math.max(0, now - pausedAt) };
}

/**
 * Turns a session into its history record. A session that ran past its end
 * (worker asleep, laptop closed) is recorded as ending when it was due.
 */
export function toRecord(session: FocusSession, now: number): SessionRecord {
  const end = endsAt(session);
  const endedAt = end !== null && now > end ? end : now;
  const focused = focusedMs(session, endedAt);
  return {
    id: session.id,
    label: session.label,
    startedAt: session.startedAt,
    endedAt,
    plannedMs: session.durationMs,
    focusedMs: focused,
    completed: focused >= session.durationMs - 1000,
  };
}

/** 25:00, or 1:05:00 for sessions over an hour. Rounds up so the display never shows 0:00 early. */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** 45m, 1h 20m. Under a minute reads as "<1m" unless it is exactly zero. */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return ms > 0 ? '<1m' : '0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

export interface DayTotal {
  /** Local midnight for the day. */
  day: number;
  focusedMs: number;
  sessions: number;
}

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export interface FocusSummary {
  todayMs: number;
  todaySessions: number;
  weekMs: number;
  weekSessions: number;
  completedRate: number | null;
  /** Oldest first, always `days` entries. */
  days: DayTotal[];
}

/** Totals by the local day a session started on. */
export function summarize(history: SessionRecord[], now: number, days = 7): FocusSummary {
  const today = startOfDay(now);
  const totals: DayTotal[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    totals.push({ day: d.getTime(), focusedMs: 0, sessions: 0 });
  }
  const byDay = new Map(totals.map((t) => [t.day, t]));
  let completed = 0;
  let counted = 0;
  for (const record of history) {
    const slot = byDay.get(startOfDay(record.startedAt));
    if (!slot) continue;
    slot.focusedMs += record.focusedMs;
    slot.sessions += 1;
    counted += 1;
    if (record.completed) completed += 1;
  }
  const last = totals[totals.length - 1]!;
  return {
    todayMs: last.focusedMs,
    todaySessions: last.sessions,
    weekMs: totals.reduce((sum, t) => sum + t.focusedMs, 0),
    weekSessions: counted,
    completedRate: counted ? completed / counted : null,
    days: totals,
  };
}
