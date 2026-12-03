import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Circle, MoreHorizontal, X, XCircle } from 'lucide-react';
import { Trust } from '../trust';

const TONES = {
  ok: { cls: 'text-ok', badge: 'bg-ok-soft', Icon: CheckCircle2 },
  warn: { cls: 'text-warn', badge: 'bg-warn-soft', Icon: AlertTriangle },
  bad: { cls: 'text-bad', badge: 'bg-bad-soft', Icon: XCircle },
  none: { cls: 'text-muted', badge: 'bg-idle', Icon: Circle },
};

export const Status: React.FC<Trust & { plain?: boolean }> = ({ label, tone, plain }) => {
  const { cls, badge, Icon } = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium align-middle ${cls} ${plain ? '' : `px-2 py-0.5 rounded ${badge}`}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden />
      {label}
    </span>
  );
};

export const Alert: React.FC<{ tone?: 'bad' | 'warn' | 'ok'; children: React.ReactNode }> = ({ tone = 'bad', children }) => {
  const { cls, badge, Icon } = TONES[tone];
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={`rounded-lg border border-line p-3 flex items-start gap-3 text-sm ${badge}`}>
      <Icon className={`w-5 h-5 shrink-0 ${cls}`} aria-hidden />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
};

export const Empty: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="py-8 max-w-prose">
    <h2>{title}</h2>
    <div className="mt-2 text-muted space-y-4">{children}</div>
  </div>
);

/** A plain-language explanation, one click away. */
export const Help: React.FC<{ title?: string; items: [string, string][] }> = ({ title = 'What do these words mean?', items }) => (
  <details className="text-sm">
    <summary className="inline-flex items-center min-h-[44px] sm:min-h-[32px] font-medium text-accent hover:underline underline-offset-4">{title}</summary>
    <dl className="mt-1 max-w-prose space-y-2">
      {items.map(([term, text]) => <div key={term}><dt className="font-medium">{term}</dt><dd className="text-muted">{text}</dd></div>)}
    </dl>
  </details>
);

/** For slow jobs: what is happening, for how long, and whether to wait. */
export const Working: React.FC<{ label: string }> = ({ label }) => {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <p className="meta">
      <span role="status">{label} This can take a minute. Stay on this screen until it finishes.</span>{' '}
      <span aria-hidden className="tabular-nums">{seconds}s</span>
    </p>
  );
};

export const Skeleton: React.FC<{ label: string }> = ({ label }) => (
  <div aria-busy="true" aria-label={label} role="status" className="space-y-3">
    {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-16 rounded-md bg-idle animate-pulse" />)}
  </div>
);

interface DialogProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

/** Native modal: the browser traps focus and makes the page inert; we restore focus on close. */
export const Dialog: React.FC<DialogProps> = ({ title, onClose, children, footer, wide }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    return () => {
      dialog.close();
      opener?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        // Cancel events from a file picker inside the dialog bubble too.
        if (e.target !== ref.current) return;
        e.preventDefault();
        onClose();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[90dvh] p-0 rounded-lg border border-line bg-surface text-ink shadow-xl open:flex flex-col`}
    >
      <div className="flex items-start justify-between gap-3 p-4 border-b border-line">
        <h2 id={titleId} className="min-w-0 pt-1.5 break-words">{title}</h2>
        <button type="button" className="btn-icon" onClick={onClose} aria-label="Close"><X className="w-5 h-5" /></button>
      </div>
      <div className="p-4 overflow-y-auto min-h-0">{children}</div>
      {footer && <div className="p-4 border-t border-line flex flex-wrap justify-end gap-3">{footer}</div>}
    </dialog>
  );
};

interface Confirmation { title: string; body: string; action: string; run: () => void; }

/** Replaces window.confirm. Render `dialog`, call `ask`. */
export const useConfirm = () => {
  const [c, setC] = useState<Confirmation | null>(null);
  const dialog = c && (
    <Dialog
      title={c.title}
      onClose={() => setC(null)}
      footer={
        <>
          <button className="btn" data-autofocus onClick={() => setC(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={() => { setC(null); c.run(); }}>{c.action}</button>
        </>
      }
    >
      <p>{c.body}</p>
    </Dialog>
  );
  return { ask: setC, dialog };
};

export interface MenuItem { label: string; onSelect: () => void; danger?: boolean; disabled?: boolean; }

export const Menu: React.FC<{ label: string; items: MenuItem[] }> = ({ label, items }) => {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = (refocus = false) => {
    if (!ref.current?.open) return;
    ref.current.open = false;
    if (refocus) ref.current.querySelector('summary')?.focus();
  };
  useEffect(() => {
    const outside = (e: Event) => { if (!ref.current?.contains(e.target as Node)) close(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, []);
  return (
    <details ref={ref} className="relative" onKeyDown={(e) => e.key === 'Escape' && close(true)}>
      <summary className="btn-icon list-none border border-edge [&::-webkit-details-marker]:hidden" aria-label={label} title={label}>
        <MoreHorizontal className="w-5 h-5" aria-hidden />
      </summary>
      <div className="absolute right-0 z-30 mt-2 w-56 py-1 rounded-md border border-line bg-surface shadow-lg">
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            disabled={it.disabled}
            onClick={() => { close(true); it.onSelect(); }}
            className={`block w-full min-h-[44px] px-4 text-left text-sm hover:bg-raised disabled:opacity-50 ${it.danger ? 'text-bad' : ''}`}
          >
            {it.label}
          </button>
        ))}
      </div>
    </details>
  );
};

export interface TabDef { id: string; label: string; }

export const Tabs: React.FC<{ label: string; tabs: TabDef[]; value: string; onChange: (id: string) => void; children: React.ReactNode }> = ({
  label, tabs, value, onChange, children,
}) => {
  const base = useId();
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On phones the row scrolls sideways: bring the chosen tab into view without moving the page.
    const el = document.getElementById(`${base}-${value}`);
    if (el && list.current) list.current.scrollLeft = el.offsetLeft - list.current.offsetLeft - 16;
  }, [value, tabs.map((t) => t.label).join()]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const tab = tabs[(next + tabs.length) % tabs.length];
    onChange(tab.id);
    document.getElementById(`${base}-${tab.id}`)?.focus();
  };
  return (
    <div className="rounded-lg border border-line bg-surface">
      <div ref={list} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex sm:flex-wrap gap-x-6 px-4 sm:px-6 border-b border-line overflow-x-auto overflow-y-hidden">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`${base}-${t.id}`}
            role="tab"
            aria-selected={t.id === value}
            aria-controls={`${base}-panel`}
            tabIndex={t.id === value ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`min-h-[44px] shrink-0 whitespace-nowrap border-b-2 text-sm font-semibold ${t.id === value ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-${value}`} className="p-4 sm:p-6">{children}</div>
    </div>
  );
};

export const Ext: React.FC<{ href?: string | null; children: React.ReactNode }> = ({ href, children }) =>
  href ? <a className="link" href={href} target="_blank" rel="noreferrer">{children}</a> : <>{children}</>;

export const day = (iso: string) => {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export const saveBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};
