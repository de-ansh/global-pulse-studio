import React, { useState } from 'react';
import { Source, SourceCreate } from '../../types';
import { Empty, Ext, Menu, Skeleton, Status } from '../ui';
import { FeedDialog } from './FeedDialog';

interface Props {
  sources: Source[];
  loading: boolean;
  onSeedDefaults: () => void;
  isSeeding: boolean;
  onCreate: (s: SourceCreate) => Promise<void>;
  onUpdate: (id: string, s: SourceCreate) => Promise<void>;
  onToggle: (s: Source) => void;
  onDelete: (s: Source) => void;
}

const GOVERNANCE: Record<string, string> = {
  state_controlled: 'State-controlled media',
  public_broadcaster: 'Public broadcaster',
  independent_investigative: 'Independent investigative',
};

export const Feeds: React.FC<Props> = (p) => {
  const [dialog, setDialog] = useState<Source | 'new' | null>(null);
  const editing = dialog === 'new' ? null : dialog;
  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1>News feeds</h1>
          <p className="mt-2 text-muted max-w-prose">The outlets stories are gathered from. Changes affect the whole team.</p>
        </div>
        <div className="flex flex-wrap gap-3 shrink-0">
          <button className="btn" onClick={p.onSeedDefaults} disabled={p.isSeeding}>{p.isSeeding ? 'Adding…' : 'Add default feeds'}</button>
          <button className="btn btn-primary" onClick={() => setDialog('new')}>Add feed</button>
        </div>
      </header>

      {p.loading ? <Skeleton label="Loading feeds" /> : p.sources.length === 0 ? (
        <Empty title="No feeds yet"><p>Add the default feeds, or add your own with an RSS link.</p></Empty>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {p.sources.map((s) => (
            <li key={s.id} className="py-4 flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2>{s.name}</h2>
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                  {!s.is_active ? <Status label="Paused" tone="none" /> : s.last_error ? <Status label="Last fetch failed" tone="bad" /> : <Status label="Active" tone="ok" />}
                  <span className="meta">
                    {s.region}, reliability {Math.round(s.reliability_score * 100)}%{GOVERNANCE[s.governance_type || ''] && `, ${GOVERNANCE[s.governance_type || '']}`}
                  </span>
                </div>
                {s.last_error && <p className="text-sm mt-1 break-words">{s.last_error}</p>}
                <p className="meta mt-1">
                  {s.last_fetched_at ? `Last fetched ${new Date(s.last_fetched_at).toLocaleString()}` : 'Not fetched yet'}. <Ext href={s.feed_url}>View feed</Ext>
                </p>
              </div>
              <Menu
                label={`Actions for ${s.name}`}
                items={[
                  { label: 'Edit', onSelect: () => setDialog(s) },
                  { label: s.is_active ? 'Pause' : 'Resume', onSelect: () => p.onToggle(s) },
                  { label: 'Delete', danger: true, onSelect: () => p.onDelete(s) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {dialog && <FeedDialog initial={editing} onClose={() => setDialog(null)} onSubmit={editing ? (d) => p.onUpdate(editing.id, d) : p.onCreate} />}
    </div>
  );
};
