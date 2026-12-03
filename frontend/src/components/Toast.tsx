import React from 'react';
import { X } from 'lucide-react';
import { Status } from './ui';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
  retry?: () => void;
}

const TONE = { success: 'ok', error: 'bad', info: 'none' } as const;

export const Toast: React.FC<{ toasts: ToastMessage[]; onDismiss: (id: string) => void }> = ({ toasts, onDismiss }) => (
  <div className="fixed bottom-4 inset-x-4 sm:left-auto sm:w-96 z-50 space-y-2 pointer-events-none" aria-live="polite">
    {toasts.map((t) => (
      <div key={t.id} role={t.type === 'error' ? 'alert' : undefined} className="pointer-events-auto flex items-start gap-2 p-3 rounded-lg border border-line bg-surface shadow-lg">
        <div className="flex-1 min-w-0 pt-2">
          <Status label={t.title} tone={TONE[t.type]} />
          {t.description && <p className="mt-1 text-sm break-words">{t.description}</p>}
          {t.retry && <button className="btn-text" onClick={() => { onDismiss(t.id); t.retry!(); }}>Try again</button>}
        </div>
        <button className="btn-icon" onClick={() => onDismiss(t.id)} aria-label="Dismiss message"><X className="w-4 h-4" /></button>
      </div>
    ))}
  </div>
);
