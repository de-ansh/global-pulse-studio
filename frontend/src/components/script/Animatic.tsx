import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { Alert, Working } from '../ui';

export const Animatic: React.FC<{ projectId: string; filename: string; hasAi: boolean }> = ({ projectId, filename, hasAi }) => {
  const [audio, setAudio] = useState(hasAi);
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const render = async () => {
    setBusy(true);
    setError(null);
    setUrl(null);
    try {
      const blob = await api.downloadAnimatic(projectId, { withAudio: audio });
      if (live.current) setUrl(URL.createObjectURL(blob));
    } catch (err: any) {
      if (live.current) setError(err.message || 'The rough cut could not be made.');
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h3>Rough cut</h3>
      <p className="meta max-w-prose">
        A title card, then each line with its image (slowly zooming) and captions, then the sources.
        Lines without an image show their visual idea instead. Lines that need a source are left out.
      </p>
      <label className="flex items-center gap-2 min-h-[44px] text-sm">
        <input type="checkbox" className="w-5 h-5 accent-accent" checked={audio} disabled={busy || !hasAi} onChange={(e) => setAudio(e.target.checked)} />
        AI narration, timed line by line
      </label>
      {audio && <p className="meta">Each line is voiced once and reused, so making it again only voices lines you changed.</p>}
      {error && <Alert>{error}</Alert>}
      {busy && <Working label={audio ? 'Voicing lines and making the rough cut.' : 'Making the rough cut.'} />}
      {url && <video src={url} controls playsInline className="w-full rounded-md" aria-label="Rough cut preview" />}
      <div className="flex flex-wrap gap-3">
        <button className="btn" onClick={render} disabled={busy}>{busy ? 'Making rough cut…' : url ? 'Make again' : 'Make rough cut'}</button>
        {url && <a className="btn" href={url} download={filename}>Download .mp4</a>}
      </div>
    </div>
  );
};
