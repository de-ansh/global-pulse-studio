import React from 'react';
import { ProjectReadiness } from '../../types';
import { plural, Status } from '../ui';

export const Readiness: React.FC<{ readiness: ProjectReadiness }> = ({ readiness: r }) => {
  const ready = r.status === 'ready';
  return (
    <details className="panel">
      <summary className="min-h-[32px]">
        <Status label={ready ? 'Ready to record' : 'Needs checking'} tone={ready ? 'ok' : 'warn'} />
        <span className="text-sm ml-3">
          {r.confirmed_claims} of {plural(r.total_claims, 'claim')} confirmed, {plural(r.independent_origins, 'independent source')}
          {r.governance_risk === 'high' || r.governance_risk === 'mixed' ? `, ${r.governance_risk} reliance on state-controlled media` : ''}
        </span>
      </summary>
      <div className="mt-4 grid md:grid-cols-2 gap-x-8 gap-y-3">
        {r.checklist.map((c) => (
          <div key={c.id}>
            <Status label={`${c.passed ? 'Done' : 'To do'}: ${c.label}`} tone={c.passed ? 'ok' : 'warn'} />
            <p className="meta">{c.detail}</p>
          </div>
        ))}
      </div>
      {r.warnings.length > 0 && (
        <ul className="mt-4 pl-5 list-disc text-sm space-y-1">{r.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
      )}
      <p className="meta mt-4">Readiness score {r.score} of 100</p>
    </details>
  );
};
