import React from 'react';
import { Project, ProjectReadiness } from '../types';
import { StepId } from '../steps';
import { ProjectSteps } from './ProjectSteps';
import { ProjectPicker } from './ProjectPicker';
import { Menu, MenuItem } from './ui';

export interface ProjectContext {
  projects: Project[];
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onDeleteProject: () => void;
  canDelete: boolean;
  onStep: (step: StepId) => void;
  outletName: (sourceId: string) => string;
}

interface Props extends ProjectContext {
  project: Project;
  children: React.ReactNode; // the screen's primary action
  menu: MenuItem[];
  readiness: ProjectReadiness | null;
}

export const ProjectHeader: React.FC<Props> = ({ project, projects, onSelectProject, onNewProject, onDeleteProject, canDelete, children, menu, readiness, onStep }) => (
  <header className="space-y-4">
    <div className="lg:hidden"><ProjectPicker projects={projects} value={project.id} onSelect={onSelectProject} /></div>
    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-base sm:text-lg lg:text-2xl">{project.title}</h1>
        {project.owner_email && <p className="meta mt-1 break-words">Created by {project.owner_email}</p>}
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
    {readiness && <ProjectSteps readiness={readiness} onStep={onStep} />}
  </header>
);
