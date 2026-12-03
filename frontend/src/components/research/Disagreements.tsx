import React from 'react';
import { DossierContradiction } from '../../types';
import { AI_DISABLED_HINT, useFeatures } from '../../features';
import { Ext } from '../ui';

export const Disagreements: React.FC<{ items: DossierContradiction[]; onFind: () => void; isFinding: boolean }> = ({ items, onFind, isFinding }) => {
  const features = useFeatures();
  const verified = items.some((c) => c.method === 'ai_verified');
  return (
    <div className="space-y-6">
      <p className="text-muted max-w-prose">
        {verified
          ? 'Factual conflicts found by AI. Both quotes were matched word for word to their report; read them in context before scripting.'
          : 'Headlines from different outlets, paired automatically. These are not verified contradictions; read both before scripting a conflict.'}
      </p>
      <button className="btn" onClick={onFind} disabled={isFinding || !features.ai}>
        {isFinding ? 'Comparing reports…' : verified ? 'Compare again with AI' : 'Find disagreements with AI'}
      </button>
      {!features.ai && <p className="meta">{AI_DISABLED_HINT}</p>}
      {items.length === 0 && <p className="text-muted">No disagreements listed. Comparing needs at least two reports.</p>}
      <ul className="divide-y divide-line">
        {items.map((c, i) => (
          <li key={i} className="py-5">
            <h2>{c.issue}</h2>
            {c.explanation && <p className="text-sm text-muted mt-1">{c.explanation}</p>}
            <div className="mt-3 grid md:grid-cols-2 gap-6">
              {[{ text: c.side_a, side: c.a }, { text: c.side_b, side: c.b }].map(({ text, side }, j) => (
                <div key={j} className="min-w-0 pl-3 border-l border-edge">
                  <p>{text}</p>
                  {side?.url && <p className="text-sm mt-1"><Ext href={side.url}>{side.title}</Ext></p>}
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};
