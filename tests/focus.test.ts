import { describe, expect, it } from 'vitest';
import { endsAt, focusedMs, formatClock, formatDuration, isOverdue, pause, remainingMs, resume, summarize, toRecord } from '../src/shared/focus';
import type { FocusSession, SessionRecord } from '../src/shared/types';

const MIN = 60000;
const session = (over: Partial<FocusSession> = {}): FocusSession => ({
  id: 's1',
  label: '',
  startedAt: 1_000_000,
  durationMs: 25 * MIN,
  pausedTotalMs: 0,
  ...over,
});

describe('focus timing', () => {
  it('counts down from the start time', () => {
    const s = session();
    expect(remainingMs(s, s.startedAt)).toBe(25 * MIN);
    expect(remainingMs(s, s.startedAt + 10 * MIN)).toBe(15 * MIN);
    expect(endsAt(s)).toBe(s.startedAt + 25 * MIN);
  });

  it('never reports more focus than was planned, or less than zero', () => {
    const s = session();
    expect(focusedMs(s, s.startedAt + 90 * MIN)).toBe(25 * MIN);
    expect(remainingMs(s, s.startedAt + 90 * MIN)).toBe(0);
    expect(focusedMs(s, s.startedAt - 5000)).toBe(0);
  });

  it('stops the clock while paused and pushes the end time back on resume', () => {
    const start = session();
    const paused = pause(start, start.startedAt + 10 * MIN, 'manual');
    expect(endsAt(paused)).toBeNull();
    expect(isOverdue(paused, start.startedAt + 500 * MIN)).toBe(false);
    expect(remainingMs(paused, start.startedAt + 40 * MIN)).toBe(15 * MIN);

    const resumed = resume(paused, start.startedAt + 40 * MIN);
    expect(resumed.pausedAt).toBeUndefined();
    expect(resumed.pauseReason).toBeUndefined();
    expect(resumed.pausedTotalMs).toBe(30 * MIN);
    expect(endsAt(resumed)).toBe(start.startedAt + 55 * MIN);
    expect(remainingMs(resumed, start.startedAt + 45 * MIN)).toBe(10 * MIN);
  });

  it('adds up several pauses', () => {
    let s = session();
    s = resume(pause(s, s.startedAt + 5 * MIN, 'manual'), s.startedAt + 7 * MIN);
    s = resume(pause(s, s.startedAt + 10 * MIN, 'idle'), s.startedAt + 20 * MIN);
    expect(s.pausedTotalMs).toBe(12 * MIN);
    expect(focusedMs(s, s.startedAt + 22 * MIN)).toBe(10 * MIN);
  });

  it('ignores a second pause or a resume that is not needed', () => {
    const s = session();
    const paused = pause(s, s.startedAt + MIN, 'idle');
    expect(pause(paused, s.startedAt + 2 * MIN, 'manual')).toBe(paused);
    expect(resume(s, s.startedAt + MIN)).toBe(s);
  });
});

describe('session records', () => {
  it('marks a session that ran its full length as completed', () => {
    const s = session();
    const record = toRecord(s, s.startedAt + 25 * MIN);
    expect(record).toMatchObject({ completed: true, focusedMs: 25 * MIN, plannedMs: 25 * MIN, endedAt: s.startedAt + 25 * MIN });
  });

  it('records a session noticed late as ending when it was due', () => {
    const s = session();
    const record = toRecord(s, s.startedAt + 8 * 60 * MIN);
    expect(record.endedAt).toBe(s.startedAt + 25 * MIN);
    expect(record.focusedMs).toBe(25 * MIN);
    expect(record.completed).toBe(true);
  });

  it('records only focused time when ended early, excluding pauses', () => {
    const s = session();
    const paused = pause(s, s.startedAt + 10 * MIN, 'manual');
    const record = toRecord(paused, s.startedAt + 60 * MIN);
    expect(record.focusedMs).toBe(10 * MIN);
    expect(record.completed).toBe(false);
    expect(record.endedAt).toBe(s.startedAt + 60 * MIN);
  });
});

describe('formatting', () => {
  it('formats a clock', () => {
    expect(formatClock(25 * MIN)).toBe('25:00');
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(999)).toBe('0:01');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-50)).toBe('0:00');
    expect(formatClock(65 * MIN + 5000)).toBe('1:05:05');
  });

  it('formats a duration', () => {
    expect(formatDuration(0)).toBe('0m');
    expect(formatDuration(30_000)).toBe('<1m');
    expect(formatDuration(45 * MIN)).toBe('45m');
    expect(formatDuration(60 * MIN)).toBe('1h');
    expect(formatDuration(80 * MIN)).toBe('1h 20m');
  });
});

describe('summaries', () => {
  const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).getTime();
  const record = (startedAt: number, minutes: number, completed = true): SessionRecord => ({
    id: String(startedAt),
    label: '',
    startedAt,
    endedAt: startedAt + minutes * MIN,
    plannedMs: 25 * MIN,
    focusedMs: minutes * MIN,
    completed,
  });

  it('totals today and the last seven days by local start day', () => {
    const now = at(2026, 12, 2, 18);
    const history = [
      record(at(2026, 12, 2, 9), 25),
      record(at(2026, 12, 2, 0), 10, false),
      record(at(2026, 12, 1, 23), 50),
      record(at(2026, 11, 26, 8), 25),
      record(at(2026, 11, 25, 8), 99),
    ];
    const s = summarize(history, now);
    expect(s.todayMs).toBe(35 * MIN);
    expect(s.todaySessions).toBe(2);
    expect(s.weekMs).toBe(110 * MIN);
    expect(s.weekSessions).toBe(4);
    expect(s.completedRate).toBe(0.75);
    expect(s.days).toHaveLength(7);
    expect(s.days[0]!.day).toBe(at(2026, 11, 26, 0));
    expect(s.days[6]!.focusedMs).toBe(35 * MIN);
  });

  it('has no completion rate without sessions', () => {
    const s = summarize([], at(2026, 12, 2));
    expect(s.completedRate).toBeNull();
    expect(s.weekMs).toBe(0);
  });
});
