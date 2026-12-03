import React from 'react';
import { EventCluster } from '../../types';
import { Trust } from '../../trust';
import { day, plural, Status } from '../ui';

/** Independent origins, not outlets: several outlets can run the same wire copy. */
export const storyTrust = (c: EventCluster): Trust => {
  const n = c.independent_origin_count || 1;
  return n >= 2 ? { label: `${n} independent sources`, tone: 'ok' } : { label: 'Single source', tone: 'warn' };
};

interface Props { story: EventCluster; busy: boolean; onResearch: () => void; onOpen: () => void; }

export const StoryRow: React.FC<Props> = ({ story, busy, onResearch, onOpen }) => {
  const places = [...(story.chokepoints || []), ...(story.key_actors || [])].slice(0, 4).join(', ');
  const urgent = story.severity === 'crisis' || story.severity === 'escalating';
  return (
    <li className="py-5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 sm:gap-8">
      <div className="min-w-0 max-w-3xl">
        <h2 className="break-words">
          <button className="text-left hover:text-accent" onClick={onOpen}>{story.headline}</button>
        </h2>
        {story.summary && <p className="mt-1.5 text-sm text-muted line-clamp-2">{story.summary}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
          <Status {...storyTrust(story)} />
          {urgent && <Status label={story.severity === 'crisis' ? 'Crisis' : 'Escalating'} tone={story.severity === 'crisis' ? 'bad' : 'warn'} />}
          <span className="meta">
            {plural(story.article_count, 'report')}, {plural(story.source_count || 1, 'outlet')}, updated {day(story.last_updated)}
          </span>
        </div>
        {places && <p className="meta mt-1">Involves {places}</p>}
      </div>
      <button className="btn self-start" disabled={busy} onClick={onResearch} aria-label={`Research: ${story.headline}`}>Research</button>
    </li>
  );
};
