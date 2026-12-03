import React, { useEffect, useState } from 'react';
import { ProjectOverview } from '../types';
import { api } from '../api/client';
import { progress, StepId } from '../steps';
import { useUrlState } from '../useUrlState';
import { Alert, day, Empty, Skeleton } from './ui';
import { STEPS } from './ProjectSteps';

const GRID = 'xl:grid xl:grid-cols-[minmax(0,1fr)_9rem_minmax(0,16rem)_14rem_7rem] xl:gap-x-6';

interface Props { email: string | null; onNewProject: () => void; onOpen: (id: string, step: StepId) => void; }

export const Projects: React.FC<Props> = ({ email, onNewProject, onOpen }) => {
  const [projects, setProjects] = useState<ProjectOverview[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useUrlState('mine', '');
  const load = () => {
    setError(null);
    api.getProjectsOverview().then(setProjects).catch((err) => setError(err.message));
  };
  useEffect(load, []);
  const shown = (projects || []).filter((p) => !mine || p.owner_email === email);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1>Projects</h1>
          <p className="mt-1 text-sm text-muted max-w-prose">Everything the team is working on, and what each one needs next.</p>
        </div>
        <button className="btn btn-primary shrink-0 self-start" onClick={onNewProject}>New project</button>
      </header>
      {error && <Alert>Could not load projects: {error} <button className="btn-text" onClick={load}>Try again</button></Alert>}
      {!projects && !error && <Skeleton label="Loading projects" />}
      {projects?.length === 0 && <Empty title="No projects yet"><p>Pick a story in Discover, or start from your own topic.</p></Empty>}
      {!!projects?.length && email && (
        <label className="inline-flex items-center gap-2 min-h-[44px] text-sm">
          <input type="checkbox" className="w-5 h-5 accent-accent" checked={!!mine} onChange={(e) => setMine(e.target.checked ? '1' : '')} />
          Only projects I created
        </label>
      )}
      {!!projects?.length && shown.length === 0 && <p className="text-muted">You have not created any projects.</p>}
      {shown.length > 0 && (
        <div className="rounded-lg border border-line bg-surface">
          <div aria-hidden className={`hidden px-6 py-2.5 border-b border-line bg-raised rounded-t-lg text-sm font-medium text-muted ${GRID}`}>
            <span>Project</span><span>Step</span><span>Next</span><span>Created by</span><span>Updated</span>
          </div>
          <ul className="divide-y divide-line">
            {shown.map((p) => {
              const { current, next } = progress(p);
              const n = STEPS.findIndex(([id]) => id === current);
              return (
                <li key={p.id} className={`px-4 sm:px-6 py-4 hover:bg-page flex flex-wrap gap-x-4 gap-y-1 ${GRID}`}>
                  <h2 className="min-w-0 w-full break-words">
                    <button className="text-left hover:text-accent hover:underline underline-offset-4" onClick={() => onOpen(p.id, current === 'export' ? 'script' : current)}>{p.title}</button>
                  </h2>
                  <p className="text-sm"><span className="xl:sr-only">Step </span>{n + 1}. {STEPS[n][1]}</p>
                  <p className="text-sm min-w-0"><span className="xl:sr-only">Next: </span>{next}</p>
                  <p className="meta min-w-0 break-words"><span className="xl:sr-only">Created by </span>{p.owner_email || 'Unknown'}</p>
                  <p className="meta"><span className="xl:sr-only">Updated </span>{day(p.updated_at)}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
};
