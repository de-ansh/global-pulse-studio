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
  const [openId, setOpenId] = useState<string | null>(null);
  const [openOnly, setOpenOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const features = useFeatures();

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setError(null);
    api.getClaims(projectId).then((c) => live && setClaims(c)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [projectId, attempt]);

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

  const needsWork = (c: Claim) => c.status === 'unverified' || c.status === 'disputed';
  const all = claims || [];
  const shown = all.filter((c) => !openOnly || needsWork(c));
  const left = all.filter(needsWork).length;
  const at = all.findIndex((c) => c.id === openId);
  const next = [...all.slice(at + 1), ...all.slice(0, at + 1)].find((c) => needsWork(c) && c.id !== openId);
  const goNext = next && (() => setOpenId(next.id));
  useEffect(() => {
    const row = openId && document.getElementById(`fact-${openId}`);
    if (!row) return;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
  }, [openId]);
  return (
    <div className="space-y-4">
      <p className="text-muted max-w-prose">List each fact the script depends on, add evidence, and record your verdict. Facts you have not confirmed are flagged in exports.</p>
      <form onSubmit={add} className="flex flex-col sm:flex-row gap-3">
        <input className="field flex-1" aria-label="New fact to check" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="For example: Tanker seized in the Strait of Hormuz on 20 Oct" />
        <button className="btn" disabled={adding || !text.trim()}>{adding ? 'Adding…' : 'Add fact'}</button>
      </form>
      {error && <Alert>{error} {!claims && <button className="btn-text" onClick={() => setAttempt((n) => n + 1)}>Try again</button>}</Alert>}
      {!features.ai && <p className="meta">{AI_DISABLED_HINT}</p>}
      {!claims && !error && <Skeleton label="Loading facts" />}
      {claims?.length === 0 && <p className="text-muted">No facts yet. Add one above, or add the facts from a finished script on the Script screen.</p>}
      {!!claims?.length && (
        <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 min-h-[44px] text-sm">
          <input type="checkbox" className="w-5 h-5 accent-accent" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
          Only show facts that need checking
        </label>
        {goNext && <button className="btn" onClick={goNext}>Next fact to check ({left} left)</button>}
        </div>
      )}
      {!!claims?.length && shown.length === 0 && <p className="text-muted">Nothing left to check.</p>}
      {shown.length > 0 && (
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((c) => (
            <ClaimRow
              key={c.id}
              claim={c}
              projectId={projectId}
              open={c.id === openId}
              onToggle={() => setOpenId((id) => (id === c.id ? null : c.id))}
              onNext={goNext}
              onUpdate={(u) => update((prev) => prev.map((x) => (x.id === u.id ? u : x)))}
              onDelete={() => update((prev) => prev.filter((x) => x.id !== c.id))}
            />
          ))}
        </ul>
      )}
    </div>
  );
};
