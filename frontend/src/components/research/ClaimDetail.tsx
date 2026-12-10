import React, { useContext, useEffect, useState } from 'react';
import { IsAdmin } from '../../me';
import { ClaimCacheMatch, ClaimStatus, ClusterCrossCheckResult, FactCheck, PrimarySourceResults } from '../../types';
import { api } from '../../api/client';
import { useFeatures } from '../../features';
import { DetailChecks } from '../DetailChecks';
import { FactChecks } from '../FactChecks';
import { Verdict } from '../Verdict';
import { Alert, day, plural, useConfirm, Working } from '../ui';
import { ClaimProps } from './ClaimRow';
import { CrossCheck, PrimarySources } from './ClaimFindings';
import { Evidence } from './Evidence';

// One-click verdicts are offered only where the AI's verified quotes point clearly one way.
const SUGGESTED: Partial<Record<string, ClaimStatus>> = { supported: 'confirmed', contradicted: 'false' };

export const ClaimDetail: React.FC<ClaimProps> = ({ claim, projectId, onUpdate, onDelete, onNext }) => {
  const isAdmin = useContext(IsAdmin);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cache, setCache] = useState<ClaimCacheMatch | null>(null);
  const [primary, setPrimary] = useState<PrimarySourceResults | null>(null);
  const [cross, setCross] = useState<ClusterCrossCheckResult | null>(null);
  const features = useFeatures();
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    if (claim.status !== 'unverified') return;
    let live = true;
    api.getClaimCacheMatch(projectId, claim.id).then((m) => live && m.has_match && setCache(m)).catch(() => undefined); // a hint only
    return () => { live = false; };
  }, [projectId, claim.id, claim.status]);

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    try { await action(); return true; } catch (err: any) { setError(err.message); return false; } finally { setBusy(null); }
  };
  const save = (patch: Parameters<typeof api.updateClaim>[2]) =>
    run('save', async () => onUpdate(await api.updateClaim(projectId, claim.id, patch)));
  const addEvidence = (url: string, label: string) => save({ evidence: [...claim.evidence, { url, label: label.slice(0, 200) }] });

  const check = claim.ai_check;
  const suggested = check && SUGGESTED[check.verdict];
  const fid = `claim-${claim.id}`;
  return (
    <div className="space-y-6">
      {dialog}
      {error && <Alert>{error}</Alert>}
      {cache && claim.status === 'unverified' && (
        <div className="panel flex flex-wrap items-center justify-between gap-3 text-sm">
          <p>Marked {cache.status} in an earlier project, with {plural(cache.evidence?.length || 0, 'evidence link')}.</p>
          <button className="btn" disabled={busy !== null} onClick={() => run('cache', async () => { onUpdate(await api.applyClaimCache(projectId, claim.id)); setCache(null); })}>Use that verdict</button>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor={`${fid}-status`}>Your verdict</label>
          <select id={`${fid}-status`} className="field w-auto" value={claim.status} disabled={busy !== null} onChange={(e) => save({ status: e.target.value as ClaimStatus })}>
            <option value="unverified">Not checked</option><option value="confirmed">Confirmed</option><option value="disputed">Disputed</option><option value="false">False</option>
          </select>
        </div>
        <button className="btn" disabled={busy !== null || !features.ai} onClick={() => run('ai', async () => onUpdate(await api.checkClaim(projectId, claim.id)))}>
          {busy === 'ai' ? 'Checking…' : check ? 'Check again with AI' : 'Check with AI'}
        </button>
        {onNext && <button className="btn" onClick={onNext}>Next fact to check</button>}
      </div>
      {busy === 'ai' && <Working label="Comparing with the sources." />}
      {busy === 'primary' && <Working label="Searching the web." />}
      {claim.status_changed_at && <p className="meta break-words">Verdict set {claim.status_changed_by && `by ${claim.status_changed_by}, `}{day(claim.status_changed_at)}</p>}

      {check && (
        <div className="space-y-2">
          <Verdict result={check} sources={Object.fromEntries(check.sources.map((s) => [s.id, s]))} />
          <p className="meta">Compared with {plural(check.sources.length, 'source')} using {check.model}, {day(check.created_at)}</p>
          {check.claim_text !== claim.text && <p className="text-sm text-warn">The fact was edited after this check. Check it again.</p>}
          {suggested && claim.status !== suggested && (
            <button className="btn" disabled={busy !== null} onClick={() => save({ status: suggested })}>I read the quotes: mark as {suggested}</button>
          )}
        </div>
      )}

      <Evidence claim={claim} projectId={projectId} busy={busy !== null} onSave={(evidence) => save({ evidence })} />

      <section className="space-y-3">
        <h3>Look for more</h3>
        <div className="flex flex-wrap gap-3">
          <button className="btn" disabled={busy !== null || !features.ai} onClick={() => run('primary', async () => setPrimary(await api.suggestPrimarySources(projectId, claim.id)))}>
            {busy === 'primary' ? 'Searching the web…' : 'Find primary sources'}
          </button>
          <button className="btn" disabled={busy !== null} onClick={() => run('cross', async () => {
            const res = await api.crosscheckClaim(projectId, claim.id);
            setCross(res);
            if (res.auto_confirmed) { // the server changed this claim's verdict
              const fresh = (await api.getClaims(projectId)).find((c) => c.id === claim.id);
              if (fresh) onUpdate(fresh);
            }
          })}>
            {busy === 'cross' ? 'Comparing…' : 'Compare with this story’s reports'}
          </button>
        </div>
        {primary && <PrimarySources found={primary} attached={claim.evidence.map((e) => e.url)} busy={busy !== null} onAdd={addEvidence} />}
        {cross && <CrossCheck result={cross} />}
        <DetailChecks load={() => api.checkClaimDetails(projectId, claim.id)} />
        <FactChecks
          subject="this fact"
          load={() => api.getClaimFactChecks(projectId, claim.id)}
          addedUrls={claim.evidence.map((e) => e.url)}
          onAdd={async (fc: FactCheck) => { await addEvidence(fc.url, `Fact-check: ${fc.rating} (${fc.publisher})`); }}
        />
      </section>

      <div>
        <label className="label" htmlFor={`${fid}-note`}>Why this verdict?</label>
        <textarea
          id={`${fid}-note`} className="field" rows={2} maxLength={4000} defaultValue={claim.note || ''}
          onBlur={(e) => e.target.value !== (claim.note || '') && save({ note: e.target.value })}
        />
        <p className="meta mt-1" role="status">{busy === 'save' ? 'Saving…' : 'Saved when you leave the field'}</p>
      </div>

      {isAdmin && <button className="btn btn-danger" disabled={busy !== null} onClick={() => ask({
        title: 'Delete this fact?', body: 'Its evidence and notes are deleted for everyone on the team. This cannot be undone.', action: 'Delete fact',
        run: () => run('delete', async () => { await api.deleteClaim(projectId, claim.id); onDelete(); }),
      })}>Delete fact</button>}
    </div>
  );
};
