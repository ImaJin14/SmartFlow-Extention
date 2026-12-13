import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { call } from '../shared/rpc';
import { clampMinutes, MAX_FOCUS_MINUTES, MIN_FOCUS_MINUTES } from '../shared/storage';
import type { RestoreTarget, Settings, Store, Theme } from '../shared/types';
import { MAX_IMPORT_BYTES } from '../shared/workspace';
import { plural, Segmented, Switch } from '../ui/components';
import { ConfirmDialog, exportToFile } from './Workspaces';

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="setting">
      <div className="setting-text">
        <strong>{title}</strong>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

export function SettingsPage({ store }: { store: Store }) {
  const { settings } = store;
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [clearing, setClearing] = useState(false);
  const [minutes, setMinutes] = useState(String(settings.focusMinutes));
  const file = useRef<HTMLInputElement>(null);

  const update = (patch: Partial<Settings>) =>
    void call('settings.update', patch).catch((e: unknown) => setStatus({ tone: 'error', text: e instanceof Error ? e.message : String(e) }));

  const importFile = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      if (picked.size > MAX_IMPORT_BYTES) throw new Error('That file is larger than 5 MB.');
      const { imported } = await call('workspace.import', { json: await picked.text() });
      setStatus({ tone: 'success', text: `Imported ${plural(imported, 'workspace')}. Nothing you already had was changed.` });
    } catch (e) {
      setStatus({ tone: 'error', text: e instanceof Error ? e.message : String(e) });
    } finally {
      if (file.current) file.current.value = '';
    }
  };

  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <header className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Changes are saved as you make them.</p>
        </div>
      </header>

      {status && (
        <div className={`banner ${status.tone}`} role={status.tone === 'error' ? 'alert' : 'status'} style={{ marginBottom: 16 }}>
          {status.text}
        </div>
      )}

      <section className="setting-group">
        <h2>Appearance</h2>
        <div className="card">
          <Row title="Theme" hint="System follows your computer’s light or dark setting.">
            <Segmented<Theme>
              label="Theme"
              value={settings.theme}
              onChange={(theme) => update({ theme })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </Row>
        </div>
      </section>

      <section className="setting-group">
        <h2>Opening workspaces</h2>
        <div className="card">
          <Row title="Open workspaces in" hint="A new window keeps the tabs you already have separate.">
            <Segmented<RestoreTarget>
              label="Open workspaces in"
              value={settings.restoreTarget}
              onChange={(restoreTarget) => update({ restoreTarget })}
              options={[
                { value: 'new-window', label: 'New window' },
                { value: 'current-window', label: 'This window' },
              ]}
            />
          </Row>
          <Row title="Skip pages that are already open" hint="Avoids duplicates when a saved page’s exact address is open in any window.">
            <Switch label="Skip pages that are already open" checked={settings.skipOpenTabs} onChange={(skipOpenTabs) => update({ skipOpenTabs })} />
          </Row>
        </div>
      </section>

      <section className="setting-group">
        <h2>Focus</h2>
        <div className="card">
          <Row title="Default session length" hint={`Between ${MIN_FOCUS_MINUTES} and ${MAX_FOCUS_MINUTES} minutes. Used by the Start button and the keyboard shortcut.`}>
            <div className="hstack">
              <input
                className="input tabular"
                style={{ width: 76, textAlign: 'right' }}
                type="number"
                min={MIN_FOCUS_MINUTES}
                max={MAX_FOCUS_MINUTES}
                aria-label="Default session length in minutes"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                onBlur={() => {
                  const next = clampMinutes(minutes, settings.focusMinutes);
                  setMinutes(String(next));
                  if (next !== settings.focusMinutes) update({ focusMinutes: next });
                }}
              />
              <span className="muted">min</span>
            </div>
          </Row>
          <Row title="Notify me when a session ends" hint="Shows a system notification when the timer finishes.">
            <Switch label="Notify me when a session ends" checked={settings.notifications} onChange={(notifications) => update({ notifications })} />
          </Row>
          <Row title="Pause when I’m away" hint="Pauses after 5 minutes without input or when the screen locks, and resumes when you return.">
            <Switch label="Pause when I’m away" checked={settings.pauseWhenIdle} onChange={(pauseWhenIdle) => update({ pauseWhenIdle })} />
          </Row>
          <Row title="Keyboard shortcuts" hint="Alt+Shift+S opens SmartFlow. Alt+Shift+F starts, pauses or resumes a session. Alt+Shift+J opens Flow.">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => void chrome.tabs.create({ url: 'chrome://extensions/shortcuts' })}>
              Change shortcuts
            </button>
          </Row>
        </div>
      </section>

      <section className="setting-group">
        <h2>Your data</h2>
        <div className="card">
          <Row title="Back up workspaces" hint={`Downloads ${plural(store.workspaces.length, 'workspace')} as a JSON file you can keep or move to another computer.`}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={!store.workspaces.length} onClick={() => exportToFile(store.workspaces, 'backup')}>
              Export
            </button>
          </Row>
          <Row title="Import a backup" hint="Adds the workspaces from a SmartFlow backup file. Existing workspaces are never overwritten.">
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" aria-label="Backup file" tabIndex={-1} onChange={(e) => void importFile(e.target.files?.[0])} />
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => file.current?.click()}>
              Import
            </button>
          </Row>
          <Row title="Delete everything" hint="Removes all workspaces, focus history, settings, and Flow’s API keys and memory from this device.">
            <button type="button" className="btn btn-secondary btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setClearing(true)}>
              Delete all data
            </button>
          </Row>
        </div>
      </section>

      <p className="small faint">
        SmartFlow {chrome.runtime.getManifest().version}. Workspaces, history and settings are stored in this browser on this device. SmartFlow has no account, no server and no analytics. Page content is only read when you ask Flow to, on sites you allow.
      </p>

      <ConfirmDialog
        open={clearing}
        onClose={() => setClearing(false)}
        title="Delete all SmartFlow data?"
        body={`This permanently deletes ${plural(store.workspaces.length, 'workspace')}, ${plural(store.history.length, 'focus session')}, anything in Recently deleted and your settings. Export a backup first if you might want them back. Your open tabs are not affected.`}
        confirmLabel="Delete everything"
        danger
        onConfirm={async () => {
          await call('data.clear', {});
          setMinutes('25');
          setStatus({ tone: 'success', text: 'All SmartFlow data was deleted.' });
        }}
      />
    </div>
  );
}
