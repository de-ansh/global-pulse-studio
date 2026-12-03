import React from 'react';
import { ProjectReadiness } from '../../types';
import { plural, Status } from '../ui';

const RELIANCE: Record<string, string> = { high: 'High', mixed: 'Some', low: 'Low', none: 'None' };

export const Readiness: React.FC<{ readiness: ProjectReadiness }> = ({ readiness: r }) => {
  const ready = r.status === 'ready';
  return (
    <section aria-label="Readiness" className="rounded-lg border border-line bg-surface">
      <dl className="grid grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-4 p-4 sm:px-6">
        <div>
          <dt className="meta">Status</dt>
          <dd className="mt-1"><Status label={ready ? 'Ready to record' : 'Needs checking'} tone={ready ? 'ok' : 'warn'} /></dd>
        </div>
        <div>
          <dt className="meta">Claims confirmed</dt>
          <dd className="mt-1 font-semibold">
            {r.confirmed_claims} of {r.total_claims}
            <progress className="meter w-full max-w-[10rem] mt-2" aria-label="Claims confirmed" max={r.total_claims || 1} value={r.confirmed_claims} />
          </dd>
        </div>
        <div><dt className="meta">Independent sources</dt><dd className="mt-1 font-semibold">{r.independent_origins}</dd></div>
        <div><dt className="meta">State-media reliance</dt><dd className="mt-1 font-semibold">{RELIANCE[r.governance_risk] ?? r.governance_risk}</dd></div>
      </dl>
      <details className="border-t border-line px-4 sm:px-6">
        <summary className="py-3 text-sm font-medium text-accent">
          What is left to do ({plural(r.checklist.filter((c) => !c.passed).length, 'item')})
        </summary>
        <div className="pb-4 grid md:grid-cols-2 gap-x-8 gap-y-3">
          {r.checklist.map((c) => (
            <div key={c.id}>
              <Status label={`${c.passed ? 'Done' : 'To do'}: ${c.label}`} tone={c.passed ? 'ok' : 'warn'} />
              <p className="meta mt-1">{c.detail}</p>
            </div>
          ))}
          {r.warnings.length > 0 && <ul className="md:col-span-2 pl-5 list-disc text-sm space-y-1">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          <p className="meta">Readiness score {r.score} of 100</p>
        </div>
      </details>
    </section>
  );
};
