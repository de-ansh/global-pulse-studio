import React, { useEffect, useState } from 'react';
import { Claim } from '../../types';
import { api } from '../../api/client';
import { AI_DISABLED_HINT, useFeatures } from '../../features';
import { Alert, Skeleton } from '../ui';
import { ClaimRow } from './ClaimRow';

export const ClaimList: React.FC<{ projectId: string; onChanged: () => void }> = ({ projectId, onChanged }) => {
  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [text, setText] = useState('');
  const [adding, setAdding] = useState(false);
  const [openOnly, setOpenOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const features = useFeatures();

  useEffect(() => {
    let live = true;
    api.getClaims(projectId).then((c) => live && setClaims(c)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [projectId]);

  const update = (fn: (prev: Claim[]) => Claim[]) => {
    setClaims((prev) => fn(prev || []));
    onChanged();
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || adding) return;
    setAdding(true);
    setError(null);
    try {
      const created = await api.createClaim(projectId, { text: text.trim() });
      update((prev) => [...prev, created]);
      setText('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setAdding(false);
    }
  };

  const shown = (claims || []).filter((c) => !openOnly || c.status === 'unverified' || c.status === 'disputed');
  return (
    <div className="space-y-4 max-w-4xl">
      <p className="text-muted max-w-prose">List each fact the script depends on, add evidence, and record your verdict. Unconfirmed claims are flagged in exports.</p>
      <form onSubmit={add} className="flex flex-col sm:flex-row gap-3">
        <input className="field flex-1" aria-label="New claim" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="For example: Tanker seized in the Strait of Hormuz on 20 Oct" />
        <button className="btn" disabled={adding || !text.trim()}>{adding ? 'Adding…' : 'Add claim'}</button>
      </form>
      {error && <Alert>{error}</Alert>}
      {!features.ai && <p className="meta">{AI_DISABLED_HINT}</p>}
      {!claims && !error && <Skeleton label="Loading claims" />}
      {claims?.length === 0 && <p className="text-muted">No claims yet. Add one above, or add the facts from a finished script on the Script screen.</p>}
      {!!claims?.length && (
        <label className="inline-flex items-center gap-2 min-h-[44px] text-sm">
          <input type="checkbox" className="w-5 h-5 accent-accent" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
          Only show claims that need checking
        </label>
      )}
      {!!claims?.length && shown.length === 0 && <p className="text-muted">Nothing left to check.</p>}
      {shown.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((c) => (
            <ClaimRow
              key={c.id}
              claim={c}
              projectId={projectId}
              onUpdate={(u) => update((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
              onDelete={() => update((prev) => prev.filter((x) => x.id !== c.id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
};
