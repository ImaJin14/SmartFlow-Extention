import { ArrowUp, Check, CircleSlash, KeyRound, Loader2, Mic, MicOff, RotateCcw, Settings as SettingsIcon, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFlowSettings, useFlowState, usePartialReply, useWakeStatus } from '../flow/hooks';
import { isGoodbye } from '../flow/speech';
import { flowRpc, setupProblem } from '../flow/store';
import type { ChatItem, Pending, Suggestion } from '../flow/types';
import { openManager } from '../ui/browser';
import { Logo } from '../ui/components';
import { useStore, useTheme } from '../ui/hooks';
import { useVoice } from './useVoice';

const EXAMPLES = ['What tabs do I have open?', 'Save this window as a workspace', 'Start a 25 minute focus session', 'Summarise this page'];

function Row({ item }: { item: ChatItem }) {
  if (item.kind === 'action') {
    const status = item.status ?? 'done';
    return (
      <div className={`msg-action ${status}`}>
        {status === 'running' && <Loader2 size={14} className="spin" aria-label="Working" />}
        {status === 'done' && <Check size={14} aria-label="Done" style={{ color: 'var(--success)' }} />}
        {status === 'failed' && <X size={14} aria-label="Failed" style={{ color: 'var(--danger)' }} />}
        {status === 'denied' && <CircleSlash size={14} aria-label="Not done" />}
        <span>
          {item.text}
          {status === 'failed' && ' (failed)'}
          {status === 'denied' && ' (not done)'}
        </span>
      </div>
    );
  }
  if (item.kind === 'error') return <div className="msg msg-error" role="alert">{item.text}</div>;
  return <div className={`msg msg-${item.kind}`}>{item.text}</div>;
}

function AskCard({ pending, onDone }: { pending: Pending; onDone: (error: string) => void }) {
  const [busy, setBusy] = useState(false);
  const answer = async (approve: boolean) => {
    setBusy(true);
    try {
      let granted = approve;
      // Chrome only shows its permission prompt from inside a click, so the request happens here.
      if (approve && pending.kind === 'site' && pending.origin) {
        granted = await chrome.permissions.request({ origins: [pending.origin] });
      }
      await flowRpc('confirm', { id: pending.id, approve: granted });
      onDone('');
    } catch (error) {
      onDone(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ask-card" role="group" aria-label="Flow needs your answer">
      <strong>{pending.title}</strong>
      <span className="small muted">{pending.detail}</span>
      <div className="hstack">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void answer(true)}>
          {pending.kind === 'site' ? 'Allow on this site' : 'Yes, do it'}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void answer(false)}>
          No
        </button>
      </div>
    </div>
  );
}

export function Panel() {
  const store = useStore();
  const settings = useFlowSettings();
  const state = useFlowState();
  useTheme(store?.settings.theme);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const windowId = useRef<number | undefined>(undefined);
  const bottom = useRef<HTMLDivElement>(null);

  const wake = useWakeStatus();
  const partial = usePartialReply() ?? '';
  const always = settings?.listen === 'always';
  const busy = !!state && state.status !== 'idle';
  const pending = state?.pending ?? null;
  const problem = settings ? setupProblem(settings) : '';

  const send = useCallback(async (text: string, viaVoice = false) => {
    setError('');
    try {
      await flowRpc('send', { text, viaVoice, windowId: windowId.current });
      if (!viaVoice) setDraft('');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const voice = useVoice({
    handsFree: settings?.listen === 'panel' && !problem,
    asking: !!pending,
    // Saying goodbye ends the spoken conversation instead of being sent as a request.
    onRequest: (text) => void (isGoodbye(text) ? chrome.tts.stop() : send(text, true)),
    onAnswer: (approve) => {
      // Some approvals need a real click; a spoken "no" can still decline them.
      if (!pending || (pending.clickOnly && approve)) return;
      void flowRpc('confirm', { id: pending.id, approve }).catch(() => undefined);
    },
  });

  useEffect(() => {
    void chrome.windows.getCurrent().then((w) => {
      windowId.current = w.id;
    });
  }, []);

  // Fresh tidy-up suggestions whenever Flow goes quiet.
  useEffect(() => {
    if (busy || problem) return;
    let alive = true;
    void chrome.windows
      .getCurrent()
      .then((w) => flowRpc('suggestions', { windowId: w.id }))
      .then((found) => alive && setSuggestions(found))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [busy, problem, state?.items.length]);

  // In a spoken conversation, keep listening for the next thing said once the reply has been read out.
  const voiceTurn = !!state?.voiceTurn;
  const expectFollowUp = voice.expectFollowUp;
  useEffect(() => {
    if (busy || !voiceTurn) return;
    let alive = true;
    const wait = async () => {
      for (let i = 0; i < 300 && alive && (await chrome.tts.isSpeaking()); i++) await new Promise((r) => setTimeout(r, 200));
      if (alive) expectFollowUp();
    };
    void wait();
    return () => {
      alive = false;
    };
  }, [busy, voiceTurn, expectFollowUp, state?.items.length]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [state?.items.length, partial, pending]);

  const status = !state
    ? ''
    : pending
      ? 'Waiting for you'
      : state.status === 'thinking'
        ? 'Thinking…'
        : state.status === 'acting'
          ? 'Working…'
          : voice.mode === 'once' || voice.awake
            ? 'Listening…'
            : always && wake?.state === 'recording'
              ? 'Listening…'
              : always && wake?.state === 'listening'
                ? 'Listening for the wake phrase'
            : voice.mode === 'hands-free'
              ? 'Say “Hey Flow”'
              : '';

  return (
    <div className="panel-shell">
      <header className="panel-head">
        <div className="brand">
          <Logo />
          Flow
        </div>
        <div className="panel-status" role="status">
          {status && <span className={`pulse${voice.mode !== 'off' && !busy ? ' listening' : ''}`} />}
          {status}
        </div>
        <span className="spacer" />
        <button type="button" className="icon-btn" title="New conversation" aria-label="New conversation" disabled={!state?.items.length} onClick={() => void flowRpc('reset', {})}>
          <RotateCcw size={15} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" title="Flow settings" aria-label="Flow settings" onClick={() => void openManager('/flow')}>
          <SettingsIcon size={15} aria-hidden="true" />
        </button>
      </header>

      <div className="transcript" aria-live="polite">
        {problem ? (
          <div className="empty">
            <div className="empty-icon"><KeyRound size={20} aria-hidden="true" /></div>
            <h3>Set up Flow</h3>
            <p className="small">{problem} Your key stays in this browser and is only sent to the AI provider you choose.</p>
            <button type="button" className="btn btn-primary" onClick={() => void openManager('/flow')}>
              Open Flow settings
            </button>
          </div>
        ) : state && state.items.length === 0 && !busy ? (
          <div className="empty" style={{ paddingTop: 24 }}>
            <Logo size={40} />
            <h3>How can I help?</h3>
            <p className="small">Ask in your own words, or try one of these.</p>
            <div className="chips" style={{ justifyContent: 'center' }}>
              {EXAMPLES.map((example) => (
                <button key={example} type="button" className="chip" onClick={() => void send(example)}>
                  {example}
                </button>
              ))}
            </div>
          </div>
        ) : (
          state?.items.map((item) => <Row key={item.id} item={item} />)
        )}
        {partial && <div className="msg msg-assistant">{partial}</div>}
        {state?.status === 'thinking' && !partial && (
          <div className="msg-action">
            <Loader2 size={14} className="spin" aria-hidden="true" />
            Thinking…
          </div>
        )}
        {pending && <AskCard pending={pending} onDone={setError} />}
        <div ref={bottom} />
      </div>

      {!problem && (
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault();
            if (draft.trim() && !busy) void send(draft);
          }}
        >
          {voice.error === 'blocked' && (
            <div className="banner warn">
              <MicOff size={14} aria-hidden="true" />
              <span className="spacer">Chrome has not allowed the microphone for SmartFlow.</span>
              <button type="button" className="link-btn" onClick={() => void openManager('/flow/microphone')}>
                Allow
              </button>
            </div>
          )}
          {always && wake?.state === 'problem' && <div className="banner warn">{wake.message}</div>}
          {voice.error && voice.error !== 'blocked' && <p className="error-text" role="alert">{voice.error}</p>}
          {error && <p className="error-text" role="alert">{error}</p>}
          {!busy && suggestions.length > 0 && (
            <div className="chips" aria-label="Suggestions">
              {suggestions.map((s) => (
                <button key={s.id} type="button" className="chip" onClick={() => void send(s.prompt)}>
                  {s.label}
                </button>
              ))}
            </div>
          )}
          <div className="composer-row">
            <textarea
              className="textarea"
              rows={1}
              placeholder={voice.interim || (voice.mode === 'once' || voice.awake ? 'Listening…' : 'Ask Flow')}
              aria-label="Message Flow"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  if (draft.trim() && !busy) void send(draft);
                }
              }}
            />
            {voice.supported && (
              <button
                type="button"
                className="icon-btn mic"
                aria-pressed={voice.mode === 'once' || voice.awake}
                aria-label={voice.mode === 'once' ? 'Stop listening' : 'Speak to Flow'}
                title={voice.mode === 'once' ? 'Stop listening' : 'Speak to Flow'}
                onClick={voice.toggle}
              >
                <Mic size={17} aria-hidden="true" />
              </button>
            )}
            {busy ? (
              <button type="button" className="icon-btn send" aria-label="Stop Flow" title="Stop" onClick={() => void flowRpc('stop', {})}>
                <Square size={14} aria-hidden="true" />
              </button>
            ) : (
              <button type="submit" className="icon-btn send" aria-label="Send" title="Send" disabled={!draft.trim()}>
                <ArrowUp size={17} aria-hidden="true" />
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
