import type { ProjectReadiness } from './types';

export type StepId = 'story' | 'facts' | 'script' | 'export';
type Counts = Pick<ProjectReadiness, 'total_claims' | 'unverified_claims' | 'disputed_claims' | 'has_script' | 'script_lines_open'> & Partial<Pick<ProjectReadiness, 'checklist'>>;
export interface Progress { current: StepId; done: StepId[]; next: string; }

const n = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Where a project is and the one thing to do next. Advice only: no step is ever locked. */
export const progress = (r: Counts): Progress => {
  const facts = r.unverified_claims + r.disputed_claims;
  const done: StepId[] = ['story'];
  if (r.total_claims > 0 && facts === 0) done.push('facts');
  if (r.has_script && r.script_lines_open === 0) done.push('script');
  const at = (current: StepId, next: string): Progress => ({ current, done, next });

  if (facts > 0) return at('facts', `Check ${n(facts, 'fact')}.`);
  if (!r.has_script) {
    return r.total_claims === 0
      ? at('facts', 'Add the facts your video depends on. Or write the script first and pull its facts from there.')
      : at('script', 'Write the script.');
  }
  if (r.script_lines_open > 0) return at('script', `Check or fix ${n(r.script_lines_open, 'script line')}.`);
  if (r.total_claims === 0) return at('facts', 'Add the script’s facts to your list and check them.');
  if (!r.checklist) return at('export', 'Review any warnings, then export.');
  const left = r.checklist.filter((c) => !c.passed).length;
  return at('export', left ? `Review ${n(left, 'warning')} before you export.` : 'Export your script.');
};
