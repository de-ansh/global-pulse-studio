import React, { useState } from 'react';
import { Alert, Dialog } from './ui';

export const NewProjectDialog: React.FC<{ onCreate: (title: string) => Promise<void>; onClose: () => void }> = ({ onCreate, onClose }) => {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCreate(title.trim());
    } catch (err: any) {
      setError(err.message);
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="New project"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" form="new-project" className="btn btn-primary" disabled={busy || !title.trim()}>{busy ? 'Creating…' : 'Create project'}</button>
        </>
      }
    >
      <form id="new-project" onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <label className="block">
          <span className="label">What is the video about?</span>
          <input className="field" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} placeholder="Iran and the Strait of Hormuz" data-autofocus />
        </label>
      </form>
    </Dialog>
  );
};
