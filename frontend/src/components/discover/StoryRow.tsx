import React from 'react';
import { EventCluster } from '../../types';
import { Trust } from '../../trust';
import { day, plural, Status } from '../ui';

/** Independent origins, not outlets: several outlets can run the same wire copy. */
export const storyTrust = (c: EventCluster): Trust => {
  const n = c.independent_origin_count || 1;
  return n >= 2 ? { label: `${n} separate reports`, tone: 'ok' } : { label: 'Only one report', tone: 'warn' };
};

export const SEVERITY: Record<string, Trust> = { crisis: { label: 'Crisis', tone: 'bad' }, escalating: { label: 'Escalating', tone: 'warn' } };

// One column set, shared by the header and every row.
export const STORY_GRID = 'xl:grid xl:grid-cols-[minmax(0,1fr)_13rem_8rem_7rem_6.5rem] xl:gap-x-6';

interface Props { story: EventCluster; busy: boolean; onResearch: () => void; onOpen: () => void; }

export const StoryRow: React.FC<Props> = ({ story, busy, onResearch, onOpen }) => {
  const places = [...(story.chokepoints || []), ...(story.key_actors || [])].slice(0, 4).join(', ');
  const severity = SEVERITY[story.severity];
  return (
    <li className={`px-4 sm:px-6 py-4 hover:bg-page flex flex-wrap items-center xl:items-start gap-x-4 gap-y-2 ${STORY_GRID}`}>
      <div className="min-w-0 w-full">
        <h2 className="break-words"><button className="text-left hover:text-accent hover:underline underline-offset-4" onClick={onOpen}>{story.headline}</button></h2>
        {story.summary && <p className="mt-1 text-sm text-muted line-clamp-2">{story.summary}</p>}
        {places && <p className="meta mt-1">{places}</p>}
      </div>
      <div>
        <Status {...storyTrust(story)} />
        <p className="meta mt-1">{plural(story.article_count, 'report')}, {plural(story.source_count || 1, 'outlet')}</p>
      </div>
      <div>{severity ? <Status {...severity} /> : <span className="meta">Routine</span>}</div>
      <p className="meta"><span className="xl:sr-only">Updated </span>{day(story.last_updated)}</p>
      <button className="btn ml-auto xl:ml-0" disabled={busy} onClick={onResearch} aria-label={`Research: ${story.headline}`}>Research</button>
    </li>
  );
};
