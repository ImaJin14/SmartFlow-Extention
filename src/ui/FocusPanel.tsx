import { Pause, Play, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatClock, remainingMs } from '../shared/focus';
import { call } from '../shared/rpc';
import { clampMinutes, MAX_FOCUS_MINUTES, MIN_FOCUS_MINUTES } from '../shared/storage';
import type { FocusSession, Settings } from '../shared/types';
import { useAction, useNow } from './hooks';

const PRESETS = [15, 25, 45, 60, 90];

export function Ring({ fraction, size, paused, children }: { fraction: number; size: number; paused?: boolean; children: React.ReactNode }) {
  const stroke = size >= 180 ? 10 : 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className={`ring${paused ? ' paused' : ''}${size < 180 ? ' small' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
        <circle
          className="ring-value"
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={stroke}
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, fraction)))}
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

/** The focus timer: choose a length and start, or watch, pause and end the running session. */
export function FocusPanel({ session, settings, size = 200 }: { session: FocusSession | null; settings: Settings; size?: number }) {
  const [minutes, setMinutes] = useState(settings.focusMinutes);
  const [custom, setCustom] = useState('');
  const [label, setLabel] = useState('');
  const now = useNow(!!session && !session.pausedAt);
  useEffect(() => setMinutes(settings.focusMinutes), [settings.focusMinutes]);

  const start = useAction(() => call('focus.start', { minutes, label }));
  const toggle = useAction(() => call(session?.pausedAt ? 'focus.resume' : 'focus.pause', {}));
  const end = useAction(() => call('focus.end', {}));
  const error = start.error || toggle.error || end.error;

  if (session) {
    const paused = !!session.pausedAt;
    const remaining = remainingMs(session, now);
    return (
      <div className="focus-panel">
        <Ring fraction={remaining / session.durationMs} size={size} paused={paused}>
          <span className="ring-time" role="timer" aria-label={`${formatClock(remaining)} remaining`}>
            {formatClock(remaining)}
          </span>
          <span className="small muted">
            {paused ? (session.pauseReason === 'idle' ? 'Paused while away' : 'Paused') : `of ${Math.round(session.durationMs / 60000)} min`}
          </span>
        </Ring>
        {session.label && <p className="truncate" style={{ maxWidth: '100%', fontWeight: 600 }}>{session.label}</p>}
        <div className="hstack">
          <button type="button" className="btn btn-primary" disabled={toggle.busy} onClick={() => void toggle.run()}>
            {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
            {paused ? 'Resume' : 'Pause'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={end.busy} onClick={() => void end.run()}>
            <Square size={13} aria-hidden="true" />
            End session
          </button>
        </div>
        {error && <p className="error-text" role="alert">{error}</p>}
      </div>
    );
  }

  return (
    <form
      className="focus-panel"
      onSubmit={(e) => {
        e.preventDefault();
        void start.run().then((ok) => ok && setLabel(''));
      }}
    >
      <Ring fraction={1} size={size}>
        <span className="ring-time">{formatClock(minutes * 60000)}</span>
        <span className="small muted">Ready when you are</span>
      </Ring>
      <div className="presets" role="group" aria-label="Session length in minutes">
        {PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            className="preset"
            aria-pressed={minutes === p && !custom}
            onClick={() => {
              setMinutes(p);
              setCustom('');
            }}
          >
            {p}
          </button>
        ))}
        <input
          className="preset preset-custom"
          type="number"
          inputMode="numeric"
          min={MIN_FOCUS_MINUTES}
          max={MAX_FOCUS_MINUTES}
          placeholder="Custom"
          aria-label="Custom length in minutes"
          aria-pressed={!!custom}
          value={custom}
          onChange={(e) => {
            setCustom(e.target.value);
            if (e.target.value) setMinutes(clampMinutes(e.target.value, minutes));
          }}
        />
      </div>
      <input
        className="input"
        style={{ maxWidth: 320 }}
        placeholder="What are you working on? (optional)"
        aria-label="What are you working on?"
        maxLength={80}
        value={label}
        onChange={(e) => setLabel(e.target.value)}
      />
      <button type="submit" className="btn btn-primary btn-lg" disabled={start.busy}>
        <Play size={16} aria-hidden="true" />
        Start {minutes} min focus
      </button>
      {error && <p className="error-text" role="alert">{error}</p>}
    </form>
  );
}
