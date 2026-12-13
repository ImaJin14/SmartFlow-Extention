import { Mic, PanelRight, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useAutoModels, useFlowSettings, useMemories, useWakeStatus } from '../flow/hooks';
import { installedWakeModels } from '../wake/protocol';
import type { WakeModel } from '../wake/protocol';
import { BUILTIN_LANGUAGES, builtinStatus, languageModel } from '../flow/providers/builtin';
import { ANTHROPIC_MODELS, flowRpc, PROVIDERS, providersWithKeys } from '../flow/store';
import type { FlowSettings, ListenMode, ProviderName, SpeakMode } from '../flow/types';
import { Empty, Segmented, Switch } from '../ui/components';
import { useAction } from '../ui/hooks';

const API_HOSTS = Object.values(PROVIDERS).filter((p) => p.host).map((p) => `${p.host}/*`);

function Row({ title, hint, children, highlight }: { title: string; hint?: ReactNode; children?: ReactNode; highlight?: boolean }) {
  return (
    <div className="setting" style={highlight ? { background: 'var(--accent-soft)' } : undefined}>
      <div className="setting-text">
        <strong>{title}</strong>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

/** A text field that saves when you leave it, so a half-typed key is never stored. */
function SavedInput({ value, onSave, ...rest }: { value: string; onSave: (v: string) => void } & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <input
      className="input"
      {...rest}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => draft.trim() !== value && onSave(draft.trim())}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

type BuiltinState = Awaited<ReturnType<typeof builtinStatus>>;

/** Setting up Chrome's own model: check this computer can run it, download it once, then it is ready. */
function BuiltinSetup({ enabled, onReady }: { enabled: boolean; onReady: () => void }) {
  const [status, setStatus] = useState<BuiltinState | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    const check = () => void builtinStatus().then((value) => alive && setStatus(value));
    check();
    const timer = setInterval(check, 4000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  // Once the model is on this computer there is nothing more to set up.
  useEffect(() => {
    if (status === 'available' && !enabled) onReady();
  }, [status, enabled, onReady]);

  const download = async () => {
    setError('');
    setProgress(0);
    try {
      // Chrome only starts the download from a click, which is why this happens here and not in the background.
      const session = await languageModel()!.create({
        ...BUILTIN_LANGUAGES,
        monitor: (monitor) => monitor.addEventListener('downloadprogress', (event) => setProgress((event as ProgressEvent).loaded)),
      });
      session.destroy();
      setStatus(await builtinStatus());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  };

  const hint =
    status === null
      ? 'Checking this computer…'
      : status === 'available'
        ? 'Ready. It runs on this computer, so there is no key, no account, no cost and nothing is sent anywhere. It is a small model: good for simple requests, less able than Claude, OpenAI or Gemini with long or multi-step ones, and it works in English.'
        : status === 'downloading' || progress !== null
          ? `Downloading the model${progress !== null && progress > 0 ? `: ${Math.round(progress * 100)}%` : '…'} You can keep using Chrome; this page will update when it is ready.`
          : status === 'downloadable'
            ? 'This computer can run it. Chrome needs to download the model once (a few gigabytes). After that it works with no key, no account and no internet.'
            : status === 'unsupported'
              ? 'This version of Chrome does not include a built-in model. Update Chrome and try again.'
              : 'Chrome cannot run its built-in model on this computer. It needs 22 GB of free disk space and either a graphics card with more than 4 GB of memory, or 16 GB of RAM with 4 processor cores.';

  return (
    <Row title="Built-in model" hint={error || hint}>
      {status === 'available' ? (
        <span className="chip">Ready</span>
      ) : status === 'downloadable' && progress === null ? (
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void download()}>
          Download model
        </button>
      ) : null}
    </Row>
  );
}

export function FlowPage({ focus }: { focus?: string }) {
  const settings = useFlowSettings();
  const memories = useMemories();
  const auto = useAutoModels();
  const wake = useWakeStatus();
  const [wakeModels, setWakeModels] = useState<WakeModel[]>([]);
  useEffect(() => void installedWakeModels().then(setWakeModels), []);
  const phrases = wakeModels.map((m) => `“${m.phrase}”`).join(' or ');
  const [models, setModels] = useState<string[] | null>(null);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [mic, setMic] = useState('');
  const [sites, setSites] = useState<string[]>([]);

  const fail = (e: unknown) => setStatus({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
  const update = (patch: Partial<FlowSettings>) => void flowRpc('settings.update', patch).catch(fail);

  const loadSites = useCallback(() => {
    void chrome.permissions.getAll().then((all) => setSites((all.origins ?? []).filter((o) => !API_HOSTS.includes(o)).sort()));
  }, []);
  useEffect(() => {
    loadSites();
    chrome.permissions.onAdded.addListener(loadSites);
    chrome.permissions.onRemoved.addListener(loadSites);
    return () => {
      chrome.permissions.onAdded.removeListener(loadSites);
      chrome.permissions.onRemoved.removeListener(loadSites);
    };
  }, [loadSites]);

  const provider = settings?.provider ?? 'anthropic';
  useEffect(() => {
    setModels(null);
    setStatus(null);
  }, [provider]);

  const check = useAction(async () => {
    setStatus(null);
    const found = await flowRpc('models', { provider });
    setModels(found);
    setStatus({ tone: 'success', text: `Your key works. ${found.length} ${found.length === 1 ? 'model is' : 'models are'} available.` });
  });
  useEffect(() => {
    if (check.error) setStatus({ tone: 'error', text: check.error });
  }, [check.error]);

  const allowMic = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      setMic('Microphone allowed. Go back to the Flow panel and press the microphone button.');
      void flowRpc('wake.retry', {}).catch(() => undefined);
    } catch {
      setMic('Chrome did not allow the microphone. Click the icon at the left of the address bar to change it, then try again.');
    }
  };

  if (!settings) return <div className="page" role="status" aria-label="Loading" />;

  const isClaude = provider === 'anthropic';
  const isBuiltin = provider === 'builtin';
  const info = PROVIDERS[provider];
  const name = info.label;
  const company = info.company;
  const key = settings[info.key];
  const model = settings[info.model];
  const known = auto?.[provider]?.models ?? [];
  const using = known[0] ?? '';
  const options = [...new Set([...(models ?? (known.length ? known : isClaude ? ANTHROPIC_MODELS : [])), ...(model ? [model] : [])])];
  const others = providersWithKeys(settings).filter((p) => p !== provider);
  const setKey = (value: string) => update({ [info.key]: value });
  const setModel = (value: string) => update({ [info.model]: value });

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <header className="page-head">
        <div>
          <h1>Flow</h1>
          <p>An assistant you can type or talk to. It works your tabs, workspaces and focus sessions for you.</p>
        </div>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            void chrome.windows.getCurrent().then((w) => {
              if (w.id !== undefined) return chrome.sidePanel.open({ windowId: w.id });
            })
          }
        >
          <PanelRight size={16} aria-hidden="true" />
          Open Flow
        </button>
      </header>

      {status && (
        <div className={`banner ${status.tone}`} role={status.tone === 'error' ? 'alert' : 'status'} style={{ marginBottom: 16 }}>
          {status.text}
        </div>
      )}

      <section className="setting-group">
        <h2>AI provider</h2>
        <div className="card">
          <Row title="Provider" hint="Claude, OpenAI and Gemini use your own account with them. Built-in is free and runs on this computer. A tick means it is ready to use.">
            <Segmented<ProviderName>
              label="AI provider"
              value={provider}
              onChange={(next) => update({ provider: next })}
              options={[
                { value: 'anthropic', label: `Claude${settings.anthropicKey ? ' ✓' : ''}` },
                { value: 'openai', label: `OpenAI${settings.openaiKey ? ' ✓' : ''}` },
                { value: 'gemini', label: `Gemini${settings.geminiKey ? ' ✓' : ''}` },
                { value: 'builtin', label: `Built-in${settings.builtinKey ? ' ✓' : ''}` },
              ]}
            />
          </Row>
          {isBuiltin ? (
            <BuiltinSetup enabled={settings.builtinKey === 'on'} onReady={() => update({ builtinKey: 'on' })} />
          ) : (
            <>
          <Row
            title={`${name} API key`}
            hint={`Stored only in this browser and sent only to ${company}, who bill what Flow uses to your account.`}
          >
            <div className="hstack">
              <SavedInput
                type="password"
                className="input key-input"
                style={{ width: 230 }}
                aria-label={`${name} API key`}
                placeholder={info.keyHint}
                autoComplete="off"
                spellCheck={false}
                value={key}
                onSave={setKey}
              />
              <button type="button" className="btn btn-secondary btn-sm" disabled={!key || check.busy} onClick={() => void check.run()}>
                {check.busy ? 'Checking…' : 'Check key'}
              </button>
            </div>
          </Row>
          <Row
            title="Model"
            hint={
              model
                ? 'You chose this model yourself. Switch back to Automatic to let Flow pick.'
                : using
                  ? `Using ${using}, the best match your key can use. If it stops being available, Flow moves to the next.`
                  : 'Flow picks a model your key can use. Press Check key to see which, or choose one yourself.'
            }
          >
            <select className="input" style={{ width: 230 }} aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}>
              <option value="">Automatic (recommended)</option>
              {options.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          </Row>
            </>
          )}
          <Row
            title="Use my other keys if this one can’t answer"
            hint={
              others.length
                ? `If ${name} cannot answer (no credit, a rejected key, a rate limit, or not set up), Flow answers with ${others.map((p) => PROVIDERS[p].label).join(' or ')} instead and says so. A provider’s balance can’t be checked in advance, so Flow finds out by trying.`
                : 'Save a key for a second provider (choose it above and paste its key) and Flow will switch to it when this one has no credit, rejects the key or is rate-limiting you.'
            }
          >
            <Switch label="Use my other keys if this one can’t answer" checked={settings.fallback} onChange={(fallback) => update({ fallback })} />
          </Row>
          {!isBuiltin && (
          <details>
            <summary className="setting" style={{ cursor: 'pointer', borderBottom: 0 }}>
              <span className="setting-text">
                <strong>Advanced</strong>
              </span>
            </summary>
            <Row title="Custom model name" hint="For a model that is not in the list. Leave empty to use the choice above.">
              <SavedInput style={{ width: 230 }} aria-label="Custom model name" placeholder="Model name" value={options.includes(model) && known.includes(model) ? '' : model} onSave={setModel} />
            </Row>
            <Row title="Custom API address" hint={`Send requests to a proxy instead of ${company}. Leave empty unless you run one.`}>
              <SavedInput
                style={{ width: 230 }}
                aria-label="Custom API address"
                placeholder={info.host}
                value={settings[info.baseUrl]}
                onSave={(value) => update({ [info.baseUrl]: value })}
              />
            </Row>
          </details>
          )}
        </div>
      </section>

      <section className="setting-group">
        <h2>Voice</h2>
        <div className="card">
          <Row title="Read replies aloud" hint="Uses your computer’s built-in voice.">
            <Segmented<SpeakMode>
              label="Read replies aloud"
              value={settings.speak}
              onChange={(speak) => update({ speak })}
              options={[
                { value: 'voice', label: 'When I speak' },
                { value: 'always', label: 'Always' },
                { value: 'never', label: 'Never' },
              ]}
            />
          </Row>
          <Row
            title="Listen for the wake phrase"
            hint={
              settings.listen === 'always'
                ? wake?.state === 'problem'
                  ? wake.message
                  : `Listening all the time for ${phrases}, from any tab. The listening happens on this computer; nothing is recorded until the phrase is heard. Then your request is recorded and sent to your AI provider to be turned into text.`
                : settings.listen === 'panel'
                  ? 'While the Flow panel is open, say “Hey Flow” or “Hey SmartFlow”. Chrome’s speech recognition handles the audio, which usually means it is sent to Google while the panel is open.'
                  : 'Off. Use the microphone button in the panel to speak a request.'
            }
          >
            <Segmented<ListenMode>
              label="Listen for the wake phrase"
              value={settings.listen}
              onChange={(listen) => update({ listen })}
              options={[
                { value: 'off', label: 'Off' },
                { value: 'panel', label: 'Panel open' },
                ...(wakeModels.length ? [{ value: 'always' as const, label: 'Always' }] : []),
              ]}
            />
          </Row>
          <Row title="Microphone" hint={mic || 'Chrome asks once before SmartFlow can use the microphone.'} highlight={focus === 'microphone'}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void allowMic()}>
              <Mic size={14} aria-hidden="true" />
              Allow microphone
            </button>
          </Row>
        </div>
      </section>

      <section className="setting-group">
        <h2>Safety</h2>
        <div className="card">
          <Row
            title="Ask before every action"
            hint="Flow already asks before it presses a button or types on a page, and never types into password, payment or code fields. Following an ordinary link and closing a few tabs happen without asking. Turn this on to approve those as well."
          >
            <Switch label="Ask before every action" checked={settings.confirmAll} onChange={(confirmAll) => update({ confirmAll })} />
          </Row>
          <Row title="Suggest tidy-ups" hint="Offers to close duplicates, group a site’s tabs or save a busy window when you open the panel.">
            <Switch label="Suggest tidy-ups" checked={settings.suggestions} onChange={(suggestions) => update({ suggestions })} />
          </Row>
        </div>
      </section>

      <section className="setting-group">
        <h2>Sites Flow can read and act on</h2>
        <div className="card">
          {sites.length === 0 ? (
            <Row title="No sites yet" hint="Flow asks the first time it needs to read or act on a site. Sites you allow appear here." />
          ) : (
            sites.map((origin) => (
              <Row key={origin} title={origin.replace(/\/\*$/, '')}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => void chrome.permissions.remove({ origins: [origin] }).catch(fail)}>
                  Remove
                </button>
              </Row>
            ))
          )}
        </div>
      </section>

      <section className="setting-group">
        <h2>Memory</h2>
        <div className="card">
          {!memories || memories.length === 0 ? (
            <Empty icon={<Mic size={20} aria-hidden="true" />} title="Nothing remembered yet">
              <p className="small">Say “remember that…” and Flow keeps it for later conversations. Memories are stored in this browser and sent to the AI provider with each request.</p>
            </Empty>
          ) : (
            <div className="list" style={{ padding: 8 }}>
              {memories.map((m) => (
                <div className="row" key={m.id}>
                  <div className="row-main">
                    <div className="row-title">{m.text}</div>
                    <div className="row-sub">{new Date(m.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</div>
                  </div>
                  <button type="button" className="icon-btn danger" aria-label={`Forget: ${m.text}`} title="Forget" onClick={() => void flowRpc('memory.delete', { id: m.id }).catch(fail)}>
                    <X size={14} aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <p className="small faint">
        When you use Flow, your request, the conversation, the titles and addresses of your tabs and workspaces, and the text of pages you let it read are sent to the AI provider you chose, under your own account with them. Nothing is sent to SmartFlow’s developer. The conversation is kept in this browser until you press New conversation in the panel.
      </p>
    </div>
  );
}
