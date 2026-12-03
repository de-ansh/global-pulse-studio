import React, { useState } from 'react';
import { Project } from '../../types';
import { AI_DISABLED_HINT, useFeatures } from '../../features';
import { ProjectContext, ProjectHeader } from '../ProjectHeader';
import { Alert, Empty, Skeleton, Tabs, useConfirm } from '../ui';
import { ExportDialog } from './ExportDialog';
import { Plan } from './Plan';
import { ScriptView } from './ScriptView';
import { useScript } from './useScript';

interface Props extends ProjectContext {
  project: Project;
  onRefreshOutline: () => void;
  isGeneratingOutline: boolean;
  onSelectAngle: (title: string) => void;
  onUpdateDuration: (mins: number) => void;
}

const TABS = [{ id: 'script', label: 'Script' }, { id: 'plan', label: 'Angle, length and outline' }];

export const ScriptScreen: React.FC<Props> = (p) => {
  const { project } = p;
  const state = useScript(project.id);
  const [tab, setTab] = useState('script');
  const [exporting, setExporting] = useState(false);
  const { ask, dialog } = useConfirm();
  const features = useFeatures();
  const working = state.busy !== null;
  const writing = state.busy === 'write';

  const rewrite = () => ask({
    title: 'Rewrite the script?',
    body: 'This replaces the current script and its checks for everyone on the team. Export it first if you want to keep it.',
    action: 'Rewrite script',
    run: state.write,
  });
  const menu = state.script
    ? [
        { label: 'Check lines with AI', onSelect: state.check, disabled: working || !features.ai },
        { label: 'Add facts to claims', onSelect: state.extractClaims, disabled: working || !features.ai },
        { label: 'Rewrite script', onSelect: rewrite, disabled: working || !features.ai },
      ]
    : [];

  return (
    <div className="space-y-6">
      {dialog}
      <ProjectHeader {...p} menu={menu}>
        <button className={state.script ? 'btn btn-primary' : 'btn'} onClick={() => setExporting(true)}>Export</button>
      </ProjectHeader>
      {!features.ai && <Alert tone="warn">{AI_DISABLED_HINT}</Alert>}
      {state.error && <Alert>{state.error}</Alert>}
      {state.notice && <Alert tone="ok">{state.notice}</Alert>}
      {working && (
        <p role="status" className="meta">
          {writing ? 'Writing the script. This can take a minute…' : state.busy === 'check' ? 'Checking every line…' : 'Working…'}
        </p>
      )}
      <Tabs label="Script" tabs={TABS} value={tab} onChange={setTab}>
        {tab === 'plan' ? (
          <Plan {...p} />
        ) : state.loading ? (
          <Skeleton label="Loading script" />
        ) : state.script ? (
          <ScriptView script={state.script} projectTitle={project.title} state={state} onCheck={state.check} canCheck={features.ai && !working} />
        ) : !state.error && (
          <Empty title="No script yet">
            <p>The script is written only from this story’s reports and your claims. Every factual line must cite one.</p>
            <button className="btn btn-primary" disabled={working || !features.ai} onClick={state.write}>{writing ? 'Writing…' : 'Write script'}</button>
          </Empty>
        )}
      </Tabs>
      {exporting && <ExportDialog project={project} script={state.script} pkg={state.pkg} onClose={() => setExporting(false)} />}
    </div>
  );
};
