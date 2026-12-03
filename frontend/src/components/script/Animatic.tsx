import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import { Alert } from '../ui';

export const Animatic: React.FC<{ projectId: string; filename: string; hasAi: boolean }> = ({ projectId, filename, hasAi }) => {
  const [audio, setAudio] = useState(false);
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
      if (live.current) setError(err.message || 'The draft video could not be made.');
    } finally {
      if (live.current) setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <h3>Draft video</h3>
      <label className="flex items-center gap-2 min-h-[44px] text-sm">
        <input type="checkbox" className="w-5 h-5 accent-accent" checked={audio} disabled={busy || !hasAi} onChange={(e) => setAudio(e.target.checked)} />
        Include AI narration
      </label>
      {error && <Alert>{error}</Alert>}
      {url && <video src={url} controls playsInline className="w-full rounded-md" aria-label="Draft video preview" />}
      <div className="flex flex-wrap gap-3">
        <button className="btn" onClick={render} disabled={busy}>{busy ? 'Making video…' : url ? 'Make again' : 'Make video'}</button>
        {url && <a className="btn" href={url} download={filename}>Download .mp4</a>}
      </div>
    </div>
  );
};
