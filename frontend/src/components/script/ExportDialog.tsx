import React, { useState } from 'react';
import { NarrationScript, Project, ProjectProductionPackage } from '../../types';
import { api } from '../../api/client';
import { AI_DISABLED_HINT, useFeatures } from '../../features';
import { Alert, Dialog, plural, saveBlob } from '../ui';
import { Animatic } from './Animatic';

interface Props { project: Project; script: NarrationScript | null; pkg: ProjectProductionPackage | null; onClose: () => void; }
interface Item { name: string; use: string; ext: string; suffix: string; get: () => Promise<Blob | string>; text?: boolean; ai?: boolean; }

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'script';

export const ExportDialog: React.FC<Props> = ({ project, script, pkg, onClose }) => {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [animatic, setAnimatic] = useState(false);
  const [firstShot, setFirstShot] = useState('1');
  const [lastShot, setLastShot] = useState('');
  const features = useFeatures();
  const id = project.id;

  const documents: Item[] = [
    { name: 'Script brief', use: 'For writers and editors', ext: 'md', suffix: 'brief', text: true, get: () => api.exportMarkdown(id) },
    { name: 'Source sheet', use: 'Every citation, for review', ext: 'md', suffix: 'source-sheet', text: true, get: async () => (await api.getSourceSheet(id)).markdown },
    { name: 'Source sheet PDF', use: 'For legal and editorial', ext: 'pdf', suffix: 'source-sheet', get: () => api.downloadSourceSheetPdf(id) },
  ];
  const production: Item[] = [
    { name: 'Shot list', use: 'Readable document', ext: 'md', suffix: 'shotlist', get: () => api.downloadShotlist(id, 'md') },
    { name: 'Shot list spreadsheet', use: 'For production tracking', ext: 'csv', suffix: 'shotlist', get: () => api.downloadShotlist(id, 'csv') },
    { name: 'Captions', use: 'Subtitle file', ext: 'srt', suffix: 'captions', get: () => api.downloadCaptions(id, 'srt') },
    { name: 'Narration audio', use: 'AI voice, timed like the rough cut', ext: 'wav', suffix: 'narration', ai: true, get: () => api.synthesizeNarration(id) },
    { name: 'Premiere timeline', use: 'Premiere Pro or Resolve', ext: 'xml', suffix: 'timeline', get: () => api.downloadTimelineExport(id, 'premiere', 30) },
    { name: 'Final Cut timeline', use: 'Final Cut Pro or Resolve', ext: 'fcpxml', suffix: 'timeline', get: () => api.downloadTimelineExport(id, 'fcpxml', 30) },
    { name: 'EDL timeline', use: 'Resolve or Avid', ext: 'edl', suffix: 'timeline', get: () => api.downloadTimelineExport(id, 'edl', 30) },
  ];

  const run = async (it: Item, copy: boolean) => {
    setBusy(it.name);
    setError(null);
    setDone(null);
    try {
      const out = await it.get();
      if (copy) await navigator.clipboard.writeText(out as string);
      else saveBlob(typeof out === 'string' ? new Blob([out], { type: 'text/markdown;charset=utf-8' }) : out, `${slug(script?.content.title || project.title)}-${it.suffix}.${it.ext}`);
      setDone(`${it.name} ${copy ? 'copied' : 'downloaded'}.`);
    } catch (err: any) {
      setError(`${it.name} failed: ${err.message}`);
    } finally {
      setBusy(null);
    }
  };

  const row = (it: Item) => (
    <li key={it.name} className="py-2 flex flex-wrap items-center justify-between gap-x-4">
      <div><p className="font-semibold text-sm">{it.name} <span className="meta font-normal">.{it.ext}</span></p><p className="meta">{it.use}</p></div>
      <div className="flex gap-5">
        {it.text && <button className="btn-text" disabled={busy !== null} onClick={() => run(it, true)} aria-label={`Copy ${it.name}`}>Copy</button>}
        <button className="btn-text" disabled={busy !== null || (it.ai && !features.ai)} onClick={() => run(it, false)} aria-label={`Download ${it.name}`}>{busy === it.name ? 'Preparing…' : 'Download'}</button>
      </div>
    </li>
  );
  const tools = pkg?.render_toolchain;
  const first = Number(firstShot);
  const last = Number(lastShot || pkg?.total_shots || 0);
  const validRange = Number.isInteger(first) && Number.isInteger(last) && first >= 1 && last >= first && last <= (pkg?.total_shots || 0);
  const canRenderKit = tools?.available !== false && !(project.language === 'hi' && tools?.hindi_text === false);
  const kit: Item = {
    name: 'YouTube recording kit', use: '', ext: 'zip', suffix: 'youtube-kit',
    get: () => api.downloadRecordingKit(id, first, last),
  };

  return (
    <Dialog title="Export" onClose={onClose}>
      <div className="space-y-6">
        {error && <Alert>{error}</Alert>}
        <p role="status" className="text-sm text-ok">{done}</p>
        <section><h3>Documents</h3><ul className="divide-y divide-line">{documents.map(row)}</ul></section>
        {pkg && pkg.total_shots > 0 && (
          <section className="space-y-3">
            <h3>YouTube recording kit</h3>
            <p className="meta">A silent vertical MP4, timed read-aloud script, caption guide and source credits. Choose up to 3 minutes, including credits.</p>
            <div className="flex flex-wrap items-end gap-3">
              <label className="text-sm">First shot
                <input className="field mt-1 block w-24" type="number" min={1} max={pkg.total_shots} value={firstShot} onChange={e => setFirstShot(e.target.value)} />
              </label>
              <label className="text-sm">Last shot
                <input className="field mt-1 block w-24" type="number" min={first || 1} max={pkg.total_shots} value={lastShot === '' ? '' : lastShot} placeholder={String(pkg.total_shots)} onChange={e => setLastShot(e.target.value)} />
              </label>
              <button className="btn" disabled={!validRange || !canRenderKit || busy !== null} onClick={() => run(kit, false)}>
                {busy === kit.name ? 'Rendering…' : 'Download recording kit'}
              </button>
            </div>
            {!canRenderKit && <p className="meta">Recording kits need the server’s video and language rendering tools.</p>}
          </section>
        )}
        <section>
          <h3>Production</h3>
          {!pkg ? (
            <p className="meta mt-1">{script ? 'Production files are not available for this script right now.' : 'Write the script to unlock these.'}</p>
          ) : (
            <>
              <p className="meta mt-1">
                {pkg.included_shots} of {plural(pkg.total_shots, 'shot')} timed, about {pkg.narration.estimated_runtime_timecode} at {pkg.narration.words_per_minute} words a minute
                {pkg.narration.voice && `, voice ${pkg.narration.voice}`}.
                {pkg.needs_source_shots > 0 && ` ${pkg.needs_source_shots} left out because they need a source.`}
              </p>
              {pkg.warnings.length > 0 && <ul className="mt-2 pl-5 list-disc text-sm text-warn">{pkg.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
              <ul className="mt-2 divide-y divide-line">{production.map(row)}</ul>
              {!features.ai && <p className="meta">{AI_DISABLED_HINT}</p>}
              <div className="pt-4 border-t border-line">
                {tools && !tools.available ? (
                  <p className="meta">The rough cut needs {tools.missing.join(' and ')} on the server.</p>
                ) : project.language === 'hi' && tools && tools.hindi_text === false ? (
                  <p className="meta">Hindi rough cuts need the FriBiDi library on the server (for example <code>apt-get install libfribidi0</code>), then a restart.</p>
                ) : animatic ? (
                  <Animatic projectId={id} filename={`${slug(pkg.title) === 'script' ? project.working_slug : slug(pkg.title)}-rough-cut.mp4`} hasAi={features.ai} />
                ) : (
                  <button className="btn" onClick={() => setAnimatic(true)}>Make a rough cut</button>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </Dialog>
  );
};
