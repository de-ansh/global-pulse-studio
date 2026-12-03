import React, { useState } from 'react';
import { Source, SourceCreate } from '../../types';
import { Alert, Dialog } from '../ui';

interface Props { initial: Source | null; onClose: () => void; onSubmit: (s: SourceCreate) => Promise<void>; }

const TYPES = [['wire', 'News outlet'], ['think_tank', 'Think tank'], ['gov', 'Official or government'], ['independent', 'Independent']];
const ECOSYSTEMS = [
  ['', 'Unclassified'], ['domestic_mainstream', 'Domestic mainstream'], ['business_geoecon', 'Domestic business'],
  ['western_mainstream', 'Western mainstream (international)'], ['pan_arab_regional', 'Pan-Arab (international)'],
  ['policy_establishment', 'Policy establishment (international)'], ['analytical_independent', 'Independent analysis'],
];

const toId = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
// Keep whatever value the feed already has, even if it is not one of ours.
const withCurrent = (options: string[][], value: string) => (options.some(([v]) => v === value) ? options : [...options, [value, value]]);

export const FeedDialog: React.FC<Props> = ({ initial, onClose, onSubmit }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reliability, setReliability] = useState(initial?.reliability_score ?? 0.85);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const val = (k: string) => String(data.get(k) || '').trim();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({
        // Names in other scripts have no a-z characters, so fall back to the feed's host.
        id: initial?.id ?? (toId(val('name')) || toId(new URL(val('url')).hostname)),
        name: val('name'),
        feed_url: val('url'),
        region: val('region'),
        source_type: val('type'),
        reliability_score: reliability,
        bias_category: val('ecosystem') || null, // null clears it when editing
        is_active: initial?.is_active ?? true,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'The feed could not be saved.');
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={initial ? `Edit ${initial.name}` : 'Add feed'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="feed-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save feed'}</button>
        </>
      }
    >
      <form id="feed-form" onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <label className="block"><span className="label">Name</span><input name="name" className="field" required pattern=".*\S.*" defaultValue={initial?.name} data-autofocus /></label>
        <label className="block"><span className="label">RSS or Atom link</span><input name="url" type="url" className="field" required defaultValue={initial?.feed_url} placeholder="https://" /></label>
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="block"><span className="label">Region</span><input name="region" className="field" required defaultValue={initial?.region ?? 'Global'} /></label>
          <label className="block"><span className="label">Type</span>
            <select name="type" className="field" defaultValue={initial?.source_type ?? 'wire'}>{withCurrent(TYPES, initial?.source_type ?? 'wire').map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
        </div>
        <label className="block"><span className="label">Media group</span>
          <select name="ecosystem" className="field" defaultValue={initial?.bias_category ?? ''}>{withCurrent(ECOSYSTEMS, initial?.bias_category ?? '').map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <span className="meta block mt-1">Used to check whether both domestic and international outlets report a story.</span>
        </label>
        <label className="block"><span className="label">Reliability: {Math.round(reliability * 100)}%</span>
          <input type="range" className="w-full h-11 accent-accent" min={Math.min(0.5, reliability)} max="1" step="0.05" value={reliability} onChange={(e) => setReliability(Number(e.target.value))} />
        </label>
      </form>
    </Dialog>
  );
};
