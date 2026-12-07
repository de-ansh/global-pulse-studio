import React, { useContext, useEffect, useRef, useState } from 'react';
import { IsAdmin } from '../../me';
import { X } from 'lucide-react';
import { ProductionShot, ScriptBeat, ScriptSource } from '../../types';
import { lineTrust, VERDICTS } from '../../trust';
import { day, Ext, Status, useConfirm } from '../ui';
import { Verdict } from '../Verdict';
import { LineEditor } from './LineEditor';
import { ScriptState } from './useScript';

interface Props { act: number; line: number; beat: ScriptBeat; sources: ScriptSource[]; shot?: ProductionShot; state: ScriptState; onDraft: (open: boolean) => void; onNext?: () => void; onClose: () => void; }

/** Sticky side panel on wide screens, bottom panel on small ones. */
export const LinePanel: React.FC<Props> = ({ act, line, beat, sources, shot, state, onDraft, onNext, onClose }) => {
  const isAdmin = useContext(IsAdmin);
  const byId = Object.fromEntries(sources.map((s) => [s.id, s]));
  const trust = lineTrust(beat);
  const ref = useRef<HTMLElement>(null);
  const { ask, dialog } = useConfirm();
  const [editing, setEditing] = useState(false);
  const uploading = shot && state.busy === `shot-${shot.shot_number}`;
  useEffect(() => { onDraft(editing); return () => onDraft(false); }, [editing]);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      aria-label="Evidence for the selected line"
      onKeyDown={(e) => {
        // Escape must not throw away a draft, or close the panel behind a dialog.
        if (e.key === 'Escape' && !editing && !(e.target as HTMLElement).closest('dialog')) onClose();
      }}
      className="fixed inset-x-0 bottom-0 z-30 max-h-[50vh] overflow-y-auto p-4 border-t border-edge bg-surface shadow-xl lg:shadow-none lg:bg-page lg:sticky lg:top-6 lg:self-start lg:max-h-[calc(100vh-3rem)] lg:border lg:border-line lg:rounded-lg outline-none"
    >
      {dialog}
      <div className="flex items-center justify-between gap-3">
        <h2>Evidence</h2>
        <button className="btn-icon" disabled={editing} onClick={onClose} aria-label="Close evidence"><X className="w-5 h-5" /></button>
      </div>
      {editing ? (
        <LineEditor act={act} line={line} beat={beat} sources={sources} state={state} onDone={() => { setEditing(false); ref.current?.focus(); }} />
      ) : (
      <div className="space-y-5">
        <div className="flex flex-wrap gap-3">
          <button className="btn" disabled={state.busy !== null} onClick={() => setEditing(true)}>Edit line</button>
          {onNext && <button className="btn" onClick={onNext}>Next line to fix</button>}
        </div>
        <div className="space-y-2 text-sm">
          {trust ? (trust !== (beat.support && VERDICTS[beat.support.verdict]) && <Status {...trust} />) : <p className="text-muted">{beat.kind === 'analysis' ? 'Analysis: say it as a viewpoint.' : 'Transition: no source needed.'}</p>}
          {beat.issues?.map((x, i) => <p key={i} className="text-warn">{x}</p>)}
          {beat.support && <Verdict result={beat.support} sources={byId} />}
        </div>
        {!!beat.history?.length && (
          <details className="text-sm">
            <summary className="min-h-[44px] sm:min-h-[32px] inline-flex items-center font-medium text-accent">Edited {beat.history.length === 1 ? 'once' : `${beat.history.length} times`}: show history</summary>
            <ol className="divide-y divide-line">
              {[...beat.history].reverse().map((h, i) => (
                <li key={i} className="py-2"><p className="text-muted">{h.by || 'Someone'}, {day(h.at)}, replaced:</p><p>{h.narration}</p></li>
              ))}
            </ol>
          </details>
        )}
        {beat.citations?.length > 0 && (
          <ul className="divide-y divide-line text-sm">
            {beat.citations.map((id) => {
              const s = byId[id];
              return (
                <li key={id} className="py-2">
                  {!s ? <span className="text-bad">Cites “{id}”, which does not exist</span>
                    : s.kind === 'article' ? <><Ext href={s.url}>{s.title}</Ext><p className="text-muted">{s.outlet}, {s.published_at}</p></>
                    : <>Your fact ({s.status}): {s.text}</>}
                </li>
              );
            })}
          </ul>
        )}
        <section className="space-y-2">
          <h2>Visual</h2>
          {beat.broll && <p className="text-sm">Suggested: {beat.broll}</p>}
          {!shot && <p className="meta">Visuals are not available for this line yet.</p>}
          {shot?.media_asset && (
            <figure>
              <img src={shot.media_asset.url} alt={shot.media_asset.caption || `Visual for this line: ${shot.media_asset.filename}`} className="w-full rounded-md border border-line" />
              <figcaption className="meta break-words">{shot.media_asset.filename}{shot.media_asset.source_credit && `. ${shot.media_asset.source_credit}`}</figcaption>
            </figure>
          )}
          {shot && (
            <div className="flex flex-wrap gap-3">
              <label className={`btn focus-within:outline focus-within:outline-2 focus-within:outline-accent ${state.busy ? 'opacity-50' : ''}`}>
                {uploading ? 'Working…' : shot.media_asset ? 'Replace image' : 'Upload image'}
                <input
                  type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={state.busy !== null}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) state.uploadVisual(shot.shot_number, f); }}
                />
              </label>
              <button className="btn" disabled={state.busy !== null} onClick={() => state.makeMap(shot.shot_number)}>Make map</button>
              {shot.media_asset && isAdmin && (
                <button className="btn" disabled={state.busy !== null} onClick={() => ask({
                  title: 'Remove this visual?', body: 'The image is deleted for everyone on the team.', action: 'Remove visual',
                  run: () => state.removeVisual(shot.shot_number, shot.media_asset!.id),
                })}>Remove</button>
              )}
            </div>
          )}
        </section>
      </div>
      )}
    </aside>
  );
};
