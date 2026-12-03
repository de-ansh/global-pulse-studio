import React, { useState } from 'react';
import { FactCheck } from '../types';
import { Alert, day, Ext } from './ui';

interface Props {
  load: () => Promise<FactCheck[]>;
  subject?: string;
  onAdd?: (fc: FactCheck) => Promise<void>;
  addedUrls?: string[];
}

export const FactChecks: React.FC<Props> = ({ load, subject = 'this story', onAdd, addedUrls = [] }) => {
  const [results, setResults] = useState<FactCheck[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showRelated, setShowRelated] = useState(false);

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    try { await action(); } catch (err: any) { setError(err.message); } finally { setBusy(null); }
  };

  // Same-claim (and unlabelled, when AI triage is off) results lead; related-topic ones are opt-in.
  const primary = (results || []).filter((r) => r.relevance !== 'related_topic');
  const related = (results || []).filter((r) => r.relevance === 'related_topic');
  const shown = showRelated ? [...primary, ...related] : primary;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3>Published fact-checks</h3>
        <button type="button" className="btn" disabled={busy !== null} onClick={() => run('search', async () => setResults(await load()))}>
          {busy === 'search' ? 'Searching…' : results ? 'Search again' : 'Search fact-checks'}
        </button>
      </div>
      {error && <Alert>{error}</Alert>}
      {results && primary.length === 0 && (
        <p className="text-sm text-muted">
          No published fact-check reviews {subject} itself{related.length > 0 && `; ${related.length} cover related claims`}. That is not
          a confirmation either way: most news facts are never fact-checked.
        </p>
      )}
      {related.length > 0 && (
        <button type="button" className="btn-text" aria-expanded={showRelated} onClick={() => setShowRelated((v) => !v)}>
          {showRelated ? 'Hide' : 'Show'} {related.length} on related topics
        </button>
      )}
      <ul className="divide-y divide-line">
        {shown.map((fc, i) => {
          const added = addedUrls.includes(fc.url);
          return (
            <li key={i} className="py-3 space-y-1">
              <p className="text-sm font-semibold">Rated “{fc.rating}” by {fc.publisher}</p>
              <p><Ext href={fc.url}>{fc.claimant && `${fc.claimant}: `}{fc.claim}</Ext></p>
              <p className="meta">
                {fc.relevance === 'same_claim' ? 'Same claim' : fc.relevance === 'related_topic' ? 'Related topic' : 'Relevance not assessed'}
                {fc.review_date && `, ${day(fc.review_date)}`}
                {fc.relevance_reason && `. ${fc.relevance_reason}`}
              </p>
              {onAdd && (
                <button type="button" className="btn-text" disabled={added || busy !== null} onClick={() => run(fc.url, () => onAdd(fc))}>
                  {added ? 'Added as evidence' : busy === fc.url ? 'Adding…' : 'Add as evidence'}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
