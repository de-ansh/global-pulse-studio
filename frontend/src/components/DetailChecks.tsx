import React, { useState } from 'react';
import { DetailChecks as Result } from '../types';
import { Alert, Ext, Status } from './ui';

// "75%", "45.2% of GDP", "89,172,767 people"
const figure = (value: number, unit: string) => (unit === 'people' ? `${value.toLocaleString()} people` : `${value}${unit}`);

/** Quotes, people's roles and economic figures, checked without AI. Shown for the editor to read, never a verdict. */
export const DetailChecks: React.FC<{ load: () => Promise<Result> }> = ({ load }) => {
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setError(null);
    try { setResult(await load()); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  const empty = result && !result.quotes.length && !result.people.length && !result.stats.length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3>Quotes, names and figures</h3>
        <button type="button" className="btn" disabled={busy} onClick={run}>{busy ? 'Checking…' : result ? 'Check again' : 'Check the details'}</button>
      </div>
      {error && <Alert>{error}</Alert>}
      {result && (
        <div className="space-y-4 text-sm" role="status">
          {empty && <p className="text-muted">No quotes, titled names or economic figures to check here.</p>}
          {result.quotes.map((q, i) => (
            <div key={`q${i}`} className="space-y-1">
              <p>“{q.quote}”</p>
              {q.found_in
                ? <p><Status label="Quote found word for word" tone="ok" /> in <Ext href={q.found_in.url}>{q.found_in.outlet || q.found_in.title || q.found_in.id}</Ext></p>
                : <Status label="Not found word for word in the sources" tone="warn" />}
            </div>
          ))}
          {result.people.map((p) => {
            const current = p.roles.filter((r) => r.current);
            return (
              <div key={p.name} className="space-y-1">
                <p>{p.title} {p.name}</p>
                {p.matches === true && <Status label="Title matches a current role" tone="ok" />}
                {p.matches === false && <Status label="No current role with this title" tone="warn" />}
                {p.matches === null && <Status label={p.wikidata_url ? 'No roles listed' : 'Not found on Wikidata'} tone="none" />}
                {p.roles.length > 0 && (
                  <p className="text-muted">
                    Wikidata: {(current.length ? current : p.roles.slice(0, 2)).map((r) => `${r.label}${r.start ? ` since ${r.start.slice(0, 4)}` : ''}${r.current ? '' : ` (until ${r.end?.slice(0, 4)})`}`).join('; ')}
                  </p>
                )}
                {p.wikidata_url && <Ext href={p.wikidata_url}>{p.label || p.name} on Wikidata</Ext>}
              </div>
            );
          })}
          {result.stats.map((s) => (
            <div key={`${s.indicator}-${s.country}`} className="space-y-1">
              <p>{s.indicator}, {s.country}{s.text_figure !== null && `: the text says ${figure(s.text_figure, s.unit)}`}</p>
              {s.close === true && <Status label="An official figure is close" tone="ok" />}
              {s.close === false && <Status label="No official figure is close" tone="warn" />}
              {s.values.length > 0
                ? <ul className="text-muted">{s.values.map((v) => <li key={`${v.source}${v.year}`}>{v.source} {v.year}{v.estimate && ' (estimate)'}: {figure(v.value, s.unit)}</li>)}</ul>
                : <p className="text-muted">No official data found.</p>}
            </div>
          ))}
          {result.errors.map((e) => <p key={e} className="text-warn">{e}</p>)}
          {!empty && <p className="meta">Wikidata and official statistics can lag behind the news. Use these to decide what to look at, not as a verdict.</p>}
        </div>
      )}
    </section>
  );
};
