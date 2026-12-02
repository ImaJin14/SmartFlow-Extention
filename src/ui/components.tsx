import { Search, Undo2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { InputHTMLAttributes, ReactNode } from 'react';
import { call } from '../shared/rpc';
import { GROUP_COLORS } from '../shared/types';
import type { GroupColor } from '../shared/types';
import { hostname } from '../shared/workspace';
import { useAction, useLastRestore } from './hooks';

export function plural(count: number, word: string, many = `${word}s`): string {
  return `${count} ${count === 1 ? word : many}`;
}

export function timeAgo(ts: number, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - ts) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function Logo({ size = 22 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22B8CC" />
          <stop offset="1" stopColor="#0B5F6C" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="6.5" fill={`url(#${id})`} />
      <path
        d="M16.2 8.4c0-1.8-1.8-3-4.2-3s-4.2 1.3-4.2 3.3c0 4.6 8.4 2.3 8.4 6.8 0 1.9-1.9 3.1-4.2 3.1s-4.2-1.2-4.2-3"
        fill="none"
        stroke="#fff"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Favicon({ src, pageUrl }: { src?: string; pageUrl: string }) {
  const [failed, setFailed] = useState(false);
  const usable = src && /^(https?:|data:image\/)/i.test(src) && !failed;
  if (usable) {
    return <img className="favicon" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  }
  return <span className="favicon favicon-fallback" aria-hidden="true">{(hostname(pageUrl) || '?').charAt(0)}</span>;
}

export function FaviconStack({ tabs, max = 5 }: { tabs: { url: string; favIconUrl?: string }[]; max?: number }) {
  // Show one icon per site so a workspace of twelve GitHub tabs is not twelve identical icons.
  const seen = new Set<string>();
  const distinct = tabs.filter((t) => {
    const host = hostname(t.url);
    if (seen.has(host)) return false;
    seen.add(host);
    return true;
  });
  const shown = distinct.slice(0, max);
  const extra = distinct.length - shown.length;
  return (
    <div className="favicon-stack" aria-hidden="true">
      {shown.map((t) => (
        <Favicon key={t.url} src={t.favIconUrl} pageUrl={t.url} />
      ))}
      {extra > 0 && <span className="more">+{extra}</span>}
    </div>
  );
}

export function GroupDot({ color }: { color: GroupColor | string }) {
  return <span className={`dot c-${color}`} aria-hidden="true" />;
}

export function ColorPicker({ value, onChange }: { value: GroupColor; onChange: (c: GroupColor) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Group colour">
      {GROUP_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={`swatch c-${color}`}
          aria-label={color}
          aria-pressed={value === color}
          title={color}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}

export function SearchInput(props: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className="search">
      <Search size={15} aria-hidden="true" />
      <input type="search" className="input" autoComplete="off" spellCheck={false} {...props} />
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <span className="switch">
      <input type="checkbox" role="switch" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span />
    </span>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  block,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
}) {
  return (
    <div className={`seg${block ? ' seg-block' : ''}`} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-icon">{icon}</div>
      <h3>{title}</h3>
      {children}
    </div>
  );
}

/** A modal built on the native dialog element, which traps focus and closes on Escape. */
export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="dialog"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="dialog-body">
          <h2>{title}</h2>
          {children}
        </div>
      )}
    </dialog>
  );
}

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  separatorBefore?: boolean;
  onSelect: () => void;
}

export function Menu({ label, trigger, items }: { label: string; trigger: ReactNode; items: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn" aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {trigger}
      </button>
      {open && (
        <div className="menu" role="menu">
          {items.map((item) => (
            <div key={item.label}>
              {item.separatorBefore && <hr />}
              <button
                type="button"
                role="menuitem"
                className={item.danger ? 'danger' : undefined}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                {item.icon}
                {item.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Shown in every view after a workspace is opened, with a way to take it back. */
export function RestoreBanner() {
  const last = useLastRestore();
  const undo = useAction(() => call('workspace.undoRestore', {}));
  if (!last) return null;
  const parts = [`Opened “${last.name}”`, plural(last.opened, 'tab')];
  if (last.skipped) parts.push(`${last.skipped} already open`);
  if (last.failed.length) parts.push(`${last.failed.length} failed`);
  return (
    <div className={`banner${last.failed.length ? ' warn' : ''}`} role="status">
      <span className="truncate spacer">{parts.join(' · ')}</span>
      {last.opened > 0 && (
        <button type="button" className="link-btn hstack" style={{ gap: 4 }} disabled={undo.busy} onClick={() => void undo.run()}>
          <Undo2 size={13} aria-hidden="true" />
          Undo
        </button>
      )}
    </div>
  );
}
