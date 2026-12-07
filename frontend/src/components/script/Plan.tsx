import React, { useEffect, useState } from 'react';
import { NarrativeAngleOption, Project } from '../../types';
import { api } from '../../api/client';
import { Alert, Empty } from '../ui';
import { LANGUAGES } from '../../languages';

interface Props { project: Project; onRefreshOutline: () => void; isGeneratingOutline: boolean; onSelectAngle: (title: string) => void; onUpdateDuration: (mins: number) => void; onUpdateLanguage: (language: string) => void; }

export const Plan: React.FC<Props> = ({ project, onRefreshOutline, isGeneratingOutline, onSelectAngle, onUpdateDuration, onUpdateLanguage }) => {
  const [angles, setAngles] = useState<NarrativeAngleOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.getProjectAngles(project.id).then((a) => live && setAngles(a)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [project.id]);
  const outline = project.script_outline;
  const lengths = [...new Set([12, 18, 25, 35, project.target_duration_mins])].sort((a, b) => a - b);

  return (
    <div className="space-y-10 max-w-3xl">
      <fieldset>
        <legend className="text-base font-semibold">Angle</legend>
        <p className="text-muted mt-1">Optional. Writing prompts built from the people and places in the coverage, not analysis of it.</p>
        {error && <Alert>Could not load angles: {error}</Alert>}
        {!angles && !error && <p className="meta mt-3" role="status">Loading angles…</p>}
        {angles && project.selected_angle && !angles.some((a) => a.title === project.selected_angle) && (
          <p className="mt-3 text-sm">Current angle, from an earlier list: {project.selected_angle}</p>
        )}
        <div className="mt-2 divide-y divide-line">
          {angles?.map((a) => (
            <label key={a.id} className="flex items-start gap-3 py-4 cursor-pointer">
              <input type="radio" name="angle" className="mt-1 w-5 h-5 shrink-0 accent-accent" checked={project.selected_angle === a.title} onChange={() => onSelectAngle(a.title)} />
              <span className="min-w-0">
                <span className="block font-semibold">{a.title}</span>
                <span className="block text-sm mt-1">{a.premise}</span>
                <span className="block meta mt-1">Tone: {a.tone}. Tension: {a.key_tension}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label className="label" htmlFor="video-length">Video length</label>
        <select id="video-length" className="field w-auto" value={project.target_duration_mins} onChange={(e) => onUpdateDuration(Number(e.target.value))}>
          {lengths.map((m) => <option key={m} value={m}>{m} minutes</option>)}
        </select>
        <p className="meta mt-1">Changing this regenerates the outline.</p>
      </div>

      <div>
        <label className="label" htmlFor="script-language">Script and video language</label>
        <select id="script-language" className="field w-auto" value={project.language || 'en'} onChange={(e) => onUpdateLanguage(e.target.value)}>
          {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>
        <p className="meta mt-1">Used the next time the script is written: narration, captions and the video follow it. Sources stay in their original language.</p>
      </div>

      {!outline ? (
        <Empty title="No outline yet">
          <p>A five-act structure with timings, questions and visual ideas. The script follows it.</p>
          <button className="btn" onClick={onRefreshOutline} disabled={isGeneratingOutline}>{isGeneratingOutline ? 'Generating…' : 'Generate outline'}</button>
        </Empty>
      ) : (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2>Outline for {project.target_duration_mins} minutes</h2>
            <button className="btn" onClick={onRefreshOutline} disabled={isGeneratingOutline}>{isGeneratingOutline ? 'Refreshing…' : 'Refresh outline'}</button>
          </div>
          {outline.acts.map((act) => (
            <details key={act.act_number} className="border-b border-line">
              <summary className="py-3 font-semibold">{act.act_number}. {act.title} <span className="meta font-normal">{act.target_timestamp}</span></summary>
              <div className="pb-4 space-y-3">
                <p>{act.narration_lead}</p>
                <h3>Questions viewers will have</h3>
                <ul className="list-disc pl-5 text-sm space-y-1">{act.key_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
                <h3>Visual ideas</h3>
                <ul className="list-disc pl-5 text-sm space-y-1">{act.visual_cues.map((v, i) => <li key={i}>{v}</li>)}</ul>
              </div>
            </details>
          ))}
          {outline.hook_variants?.length > 0 && (
            <details className="border-b border-line">
              <summary className="py-3 font-semibold">Opening ideas ({outline.hook_variants.length})</summary>
              <ul className="pb-4 space-y-4">
                {outline.hook_variants.map((h, i) => (
                  <li key={i}><h3>{h.label}</h3><p className="mt-1">“{h.narration}”</p><p className="meta mt-1">Visual: {h.visual_cue}</p></li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}
    </div>
  );
};
