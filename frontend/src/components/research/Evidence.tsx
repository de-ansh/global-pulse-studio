import React, { useState } from 'react';
import { Claim, ClaimEvidence, MediaVerificationResult } from '../../types';
import { api } from '../../api/client';
import { Alert, Ext, Status } from '../ui';

interface Props { claim: Claim; projectId: string; busy: boolean; onSave: (e: ClaimEvidence[]) => Promise<boolean>; }

export const Evidence: React.FC<Props> = ({ claim, projectId, busy, onSave }) => {
  const [media, setMedia] = useState<Record<string, MediaVerificationResult>>({});
  const [checking, setChecking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [removed, setRemoved] = useState<{ item: ClaimEvidence; at: number } | null>(null);
  const remove = async (at: number) => {
    const item = claim.evidence[at];
    if (await onSave(claim.evidence.filter((_, j) => j !== at))) setRemoved({ item, at });
  };
  const undo = async () => {
    if (removed && (await onSave([...claim.evidence.slice(0, removed.at), removed.item, ...claim.evidence.slice(removed.at)]))) setRemoved(null);
  };

  const checkMedia = async (url: string) => {
    setChecking(url);
    setError(null);
    try {
      const res = await api.verifyMedia(projectId, claim.id, url);
      setMedia((prev) => ({ ...prev, [url]: res }));
    } catch (err: any) { setError(err.message); } finally { setChecking(null); }
  };

  // A search link ("/web/*/") is only a guess; this saves or finds a real copy and stores it on the evidence.
  const archive = async (url: string) => {
    setChecking(`archive-${url}`);
    setError(null);
    try {
      const res = await api.archiveSource(projectId, url);
      await onSave(claim.evidence.map((ev) => (ev.url === url ? { ...ev, archive_url: res.archive_url } : ev)));
    } catch (err: any) { setError(err.message); } finally { setChecking(null); }
  };

  const add = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const url = String(data.get('url') || '').trim();
    if (url && (await onSave([...claim.evidence, { url, label: String(data.get('label') || '').trim() }]))) form.reset();
  };

  return (
    <section className="space-y-3">
      <h3>Evidence</h3>
      {error && <Alert>{error}</Alert>}
      {claim.evidence.length === 0 && <p className="text-sm text-muted">None yet.</p>}
      <ul className="divide-y divide-line">
        {claim.evidence.map((ev, i) => {
          const m = media[ev.url];
          return (
            <li key={`${ev.url}-${i}`} className="py-2">
              <p className="text-sm"><Ext href={ev.url}>{ev.label || ev.url}</Ext></p>
              <div className="flex flex-wrap gap-x-5">
                {ev.archive_url && !ev.archive_url.includes('/web/*/')
                  ? <a className="btn-text" href={ev.archive_url} target="_blank" rel="noreferrer">Archived copy</a>
                  : <button className="btn-text" disabled={checking !== null || busy} onClick={() => archive(ev.url)}>{checking === `archive-${ev.url}` ? 'Saving…' : 'Save to archive'}</button>}
                <button className="btn-text" disabled={checking !== null} onClick={() => checkMedia(ev.url)}>{checking === ev.url ? 'Checking…' : 'Check for recycled footage'}</button>
                <button className="btn-text" disabled={busy} aria-label={`Remove evidence ${ev.label || ev.url}`} onClick={() => remove(i)}>Remove</button>
              </div>
              {m && (
                <div className="mt-1 text-sm space-y-1" role="status">
                  <Status label={m.verdict} tone={m.risk_level === 'high' ? 'bad' : m.risk_level === 'medium' ? 'warn' : 'ok'} />
                  <p>{m.explanation}{m.earliest_seen_year && ` Earliest seen: ${m.earliest_seen_year}.`}</p>
                  {m.web_entities.length > 0 && <p className="meta">Related: {m.web_entities.join(', ')}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {removed && <p role="status" className="text-sm">Evidence removed. <button type="button" className="btn-text" disabled={busy} onClick={undo}>Undo</button></p>}
      <form onSubmit={add} className="grid sm:grid-cols-[2fr_1fr_auto] gap-3 sm:items-end">
        <label><span className="label">Link</span><input name="url" type="url" required className="field" placeholder="https://" /></label>
        <label><span className="label">Label (optional)</span><input name="label" maxLength={200} className="field" /></label>
        <button className="btn" disabled={busy}>Add evidence</button>
      </form>
    </section>
  );
};
