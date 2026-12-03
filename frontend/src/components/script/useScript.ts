import { useEffect, useRef, useState } from 'react';
import { NarrationScript, ScriptLine, ProjectProductionPackage } from '../../types';
import { api } from '../../api/client';

/** Script, its production package, and every action on them, for one project (mount with key={projectId}). */
export const useScript = (projectId: string) => {
  const [script, setScript] = useState<NarrationScript | null>(null);
  const [loading, setLoading] = useState(true);
  const [pkg, setPkg] = useState<ProjectProductionPackage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const live = useRef(true);

  useEffect(() => {
    live.current = true;
    api.getScript(projectId)
      .then((s) => live.current && setScript(s))
      .catch((err) => live.current && err.status !== 404 && setError(err.message))
      .finally(() => live.current && setLoading(false));
    return () => { live.current = false; };
  }, [projectId]);

  useEffect(() => {
    if (!script) return;
    let current = true;
    setPkg(null);
    // The package is a convenience; a failure must not hide the script.
    api.getProductionPackage(projectId).then((p) => current && setPkg(p)).catch(() => undefined);
    return () => { current = false; };
  }, [projectId, script]);

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    setRetry(null);
    setNotice(null);
    try {
      await action();
    } catch (err: any) {
      if (!live.current) return;
      setError(err.message || 'Something went wrong.');
      setRetry(() => () => { run(name, action); });
    } finally {
      if (live.current) setBusy(null);
    }
  };
  const refreshPkg = async () => {
    const p = await api.getProductionPackage(projectId);
    if (live.current) setPkg(p);
  };

  return {
    script, loading, pkg, busy, error, retry, notice,
    // Rejects on failure, so the editor can keep the text.
    editLine: async (act: number, line: number, next: ScriptLine, expected: ScriptLine) => {
      setBusy('edit');
      try {
        const s = await api.editScriptLine(projectId, act, line, next, expected);
        if (live.current) setScript(s);
      } finally {
        if (live.current) setBusy(null);
      }
    },
    reload: async () => {
      const s = await api.getScript(projectId);
      if (live.current) setScript(s);
    },
    write: () => run('write', async () => { const s = await api.generateScript(projectId); if (live.current) setScript(s); }),
    check: () => run('check', async () => { const s = await api.checkScript(projectId); if (live.current) setScript(s); }),
    extractClaims: () => run('extract', async () => {
      const added = await api.extractClaims(projectId);
      if (live.current) setNotice(added.length
        ? `${added.length} fact${added.length === 1 ? '' : 's'} added to Research, not yet checked, with their cited reports attached.`
        : 'Nothing to add: every checkable fact is already in your list.');
    }),
    uploadVisual: (shot: number, file: File) => run(`shot-${shot}`, async () => { await api.uploadAsset(projectId, shot, file); await refreshPkg(); }),
    makeMap: (shot: number) => run(`shot-${shot}`, async () => { await api.generateMap(projectId, shot); await refreshPkg(); }),
    removeVisual: (shot: number, assetId: string) => run(`shot-${shot}`, async () => { await api.deleteAsset(projectId, assetId); await refreshPkg(); }),
  };
};

export type ScriptState = ReturnType<typeof useScript>;
