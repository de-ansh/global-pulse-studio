import React from 'react';
import { Project } from '../types';
import { Menu, MenuItem } from './ui';

export interface ProjectContext {
  projects: Project[];
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onDeleteProject: () => void;
  canDelete: boolean;
  outletName: (sourceId: string) => string;
}

interface Props extends ProjectContext {
  project: Project;
  children: React.ReactNode; // the screen's primary action
  menu: MenuItem[];
}

export const ProjectHeader: React.FC<Props> = ({ project, projects, onSelectProject, onNewProject, onDeleteProject, canDelete, children, menu }) => (
  <header className="space-y-4">
    <div className="flex flex-wrap items-center gap-3">
      <label htmlFor="project-picker" className="text-sm font-semibold">Project</label>
      <select id="project-picker" className="field w-auto max-w-full min-w-0 flex-1 sm:flex-none sm:max-w-md" value={project.id} onChange={(e) => onSelectProject(e.target.value)}>
        {!projects.some((p) => p.id === project.id) && <option value={project.id}>{project.title}</option>}
        {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select>
    </div>
    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
      <div className="min-w-0">
        <h1>{project.title}</h1>
        {project.owner_email && <p className="meta mt-2 break-words">Created by {project.owner_email}</p>}
      </div>
      <div className="flex items-center justify-between gap-3 shrink-0">
        {children}
        <Menu
          label="Project actions"
          items={[
            ...menu,
            { label: 'New project', onSelect: onNewProject },
            ...(canDelete ? [{ label: 'Delete project', onSelect: onDeleteProject, danger: true }] : []),
          ]}
        />
      </div>
    </div>
  </header>
);
