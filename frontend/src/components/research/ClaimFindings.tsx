import React from 'react';
import { ClusterCrossCheckResult, PrimarySourceResults } from '../../types';
import { Trust } from '../../trust';
import { Ext, plural, Status } from '../ui';

interface PrimaryProps { found: PrimarySourceResults; attached: string[]; busy: boolean; onAdd: (url: string, label: string) => void; add?: [string, string]; }

export const PrimarySources: React.FC<PrimaryProps> = ({ found, attached, busy, onAdd, add = ['Add as evidence', 'Added as evidence'] }) => (
  <div className="panel space-y-3 text-sm">
    <p className="text-muted">AI summary of a web search. Check it against the sources.</p>
    <p className="whitespace-pre-line">{found.summary}</p>
    {found.sources.length === 0 && <p>The search returned no links.</p>}
    <ul className="divide-y divide-line">
      {found.sources.map((s) => {
        const added = attached.includes(s.url);
        return (
          <li key={s.url} className="py-2">
            <p><Ext href={s.url}>{s.domain}</Ext> {s.official && <span className="text-muted">Official source</span>}</p>
            {!s.resolved && <p className="text-warn">Temporary link; it may stop working.</p>}
            {s.snippet && <p className="text-muted">{s.snippet}</p>}
            <button className="btn-text" disabled={added || busy} onClick={() => onAdd(s.url, `${s.official ? 'Official source' : 'Source'}: ${s.domain}`)}>{added ? add[1] : add[0]}</button>
          </li>
        );
      })}
    </ul>
  </div>
);

const CROSS: Record<string, Trust> = {
  broad_consensus: { label: 'Widely reported', tone: 'ok' },
  corroborated: { label: 'Corroborated', tone: 'ok' },
  disputed: { label: 'Disputed', tone: 'bad' },
  isolated_claim: { label: 'One source only', tone: 'warn' },
  unaddressed: { label: 'Not mentioned', tone: 'none' },
};

export const CrossCheck: React.FC<{ result: ClusterCrossCheckResult }> = ({ result: r }) => (
  <div className="panel space-y-3 text-sm" role="status">
    <Status {...(CROSS[r.status] ?? { label: r.status.replace(/_/g, ' '), tone: 'none' })} />
    <p>{r.summary}</p>
    <p className="text-muted">{plural(r.independent_origins, 'separate original report')} across {plural(r.total_checked, 'report')}</p>
    {r.auto_confirmed && <p className="text-ok">Confirmed automatically: two or more separate reports say so.</p>}
    {r.recommendation && <p>{r.recommendation}</p>}
    {r.governance_warning && <p className="text-warn">{r.governance_warning}</p>}
    {r.superseded_warning && <p className="text-warn">Possible correction or retraction: {r.superseded_warning}</p>}
    {[{ title: 'Reports that conflict', list: r.disputing }, { title: 'Reports that support it', list: r.supporting }].map(({ title, list }) => list.length > 0 && (
      <div key={title}>
        <p className="font-semibold">{title}</p>
        <ul className="list-disc pl-5 space-y-1">
          {list.map((a) => <li key={a.id}>{a.outlet}: <Ext href={a.url}>{a.title}</Ext>{a.reason && ` (${a.reason})`}</li>)}
        </ul>
      </div>
    ))}
  </div>
);
