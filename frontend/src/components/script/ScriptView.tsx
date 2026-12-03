import React, { useEffect, useState } from 'react';
import { NarrationScript } from '../../types';
import { countTrust, lineTrust, MEANINGS, nextLine, Tone } from '../../trust';
import { useUrlState } from '../../useUrlState';
import { day, Ext, Help, plural, Status } from '../ui';
import { LinePanel } from './LinePanel';
import { ScriptState } from './useScript';

const SUMMARY: [string, Tone][] = [['Supported', 'ok'], ['Weak', 'warn'], ['Needs source', 'bad'], ['Contradicted', 'bad'], ['Not checked', 'none']];

interface Props { script: NarrationScript; projectTitle: string; state: ScriptState; onCheck: () => void; canCheck: boolean; }

export const ScriptView: React.FC<Props> = ({ script, projectTitle, state, onCheck, canCheck }) => {
  const [line, setLine] = useUrlState('line', '');
  const selected = line || null;
  const setSelected = (next: string | null | ((from: string | null) => string | null)) =>
    setLine((from) => (typeof next === 'function' ? next(from || null) : next) ?? '');
  const [draft, setDraft] = useState(false); // an open edit: switching lines would discard it
  const { content, stats } = script;
  const counts = countTrust(script);
  const [a, b] = (selected || '').split('-').map(Number);
  const beat = selected ? content.acts[a]?.beats[b] : undefined;
  const shotFor = (ai: number, bi: number) => state.pkg?.shots.find((s) => s.act_index === ai + 1 && s.beat_index === bi + 1);
  // On small screens the panel covers the lower half, so keep the chosen line above it.
  useEffect(() => {
    if (selected) document.getElementById(`line-${selected}`)?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  const close = () => {
    const id = selected;
    setSelected(null);
    document.getElementById(`line-${id}`)?.focus();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {SUMMARY.filter(([l]) => counts[l]).map(([l, tone]) => tone === 'ok' ? <Status key={l} label={`${counts[l]} ${l.toLowerCase()}`} tone={tone} /> : (
            <button key={l} className="btn-text" disabled={draft} aria-label={`${counts[l]} ${l.toLowerCase()}: go to the next one`} onClick={() => setSelected((from) => nextLine(script, from, l) ?? from)}>
              <Status label={`${counts[l]} ${l.toLowerCase()}`} tone={tone} /> Show
            </button>
          ))}
          {counts['Not checked'] > 0 && <button className="btn" disabled={!canCheck} onClick={onCheck}>Check lines with AI</button>}
        </div>
        <p className="meta max-w-prose">
          About {stats.word_count} words
          (target {stats.target_words}), written by {script.model} on {day(script.created_at)}.
        </p>
        <Help items={MEANINGS} />
      </div>

      <div className={beat ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10 pb-[55vh] lg:pb-0' : ''}>
        <div className="space-y-8 max-w-3xl">
          <div>
            {content.title !== projectTitle && <h2 className="text-lg">{content.title}</h2>}
            <p className="mt-1 text-muted">{content.logline}</p>
          </div>
          {content.acts.map((act, ai) => (
            <section key={ai}>
              <h2>{act.title} <span className="meta tabular-nums font-normal">{act.timecode}</span></h2>
              {act.beats.map((bt, bi) => {
                const key = `${ai}-${bi}`;
                const trust = lineTrust(bt);
                const on = selected === key;
                const sources = bt.citations?.length || 0;
                return (
                  <div key={key} className={`mt-3 pl-4 border-l-2 scroll-mt-32 scroll-mb-[55vh] lg:scroll-mb-4 ${on ? 'border-accent' : 'border-transparent'}`}>
                    <p className="leading-relaxed">{bt.narration}</p>
                    <button id={`line-${key}`} className="min-h-[44px] sm:min-h-[32px] inline-flex flex-wrap items-center gap-x-3 text-left hover:underline underline-offset-4" aria-expanded={on} aria-label={`Evidence for line ${bi + 1} of ${act.title}: ${trust?.label || bt.kind}`} disabled={draft && !on} onClick={() => (on ? !draft && close() : setSelected(key))}>
                      {trust ? <Status {...trust} plain={trust.tone === 'ok'} /> : <span className="meta capitalize">{bt.kind}</span>}
                      <span className="meta">{sources > 0 && plural(sources, 'source')}{shotFor(ai, bi)?.media_asset && `${sources > 0 ? ', ' : ''}has visual`}</span>
                    </button>
                  </div>
                );
              })}
            </section>
          ))}
          {content.open_questions?.length > 0 && (
            <section>
              <h2>Answer before recording</h2>
              <ul className="mt-2 list-disc pl-5 space-y-1">{content.open_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
            </section>
          )}
          <details>
            <summary className="min-h-[44px] text-sm font-semibold">Sources given to the writer ({script.sources.length})</summary>
            <ul className="divide-y divide-line">
              {script.sources.map((s) => (
                <li key={s.id} className="py-2 text-sm">
                  {s.kind === 'article' ? <><Ext href={s.url}>{s.title}</Ext> <span className="text-muted">{s.outlet}, {s.published_at}</span></> : <>Your fact ({s.status}): {s.text}</>}
                </li>
              ))}
            </ul>
          </details>
        </div>
        {beat && <LinePanel key={`${script.id}-${selected}`} act={a} line={b} beat={beat} sources={script.sources} shot={shotFor(a, b)} state={state} onDraft={setDraft} onNext={nextLine(script, selected) ? () => setSelected((from) => nextLine(script, from)) : undefined} onClose={close} />}
      </div>
    </div>
  );
};
