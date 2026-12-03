import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { EventCluster, Source } from '../../types';
import { Alert, day, Skeleton, Status } from '../ui';
import { StoryBody, StoryDetail } from './StoryDetail';
import { SEVERITY, storyTrust } from './StoryRow';
import { StoryFilters, useStoryMap } from './useStories';
import { WorldMap } from './WorldMap';

const WIDE = window.matchMedia('(min-width: 1280px)');

interface Props {
  filters: StoryFilters;
  version: number;
  stories: EventCluster[];
  sources: Source[];
  busy: boolean;
  onPlace: (place: string) => void;
  onResearch: (story: EventCluster) => void;
  children: React.ReactNode; // loading, empty and paging, shared with the list
}

/** List, map and details side by side on wide screens; map above the list, details in a dialog, on smaller ones. */
export const StoryMap: React.FC<Props> = ({ filters, version, stories, sources, busy, onPlace, onResearch, children }) => {
  const { data, error, retry } = useStoryMap(filters, version);
  const [open, setOpen] = useState<EventCluster | null>(null);
  const [wide, setWide] = useState(WIDE.matches);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const update = () => setWide(WIDE.matches);
    WIDE.addEventListener('change', update);
    return () => WIDE.removeEventListener('change', update);
  }, []);
  useEffect(() => { if (wide) heading.current?.focus({ preventScroll: true }); }, [open?.id]);
  const close = () => {
    const id = open?.id;
    setOpen(null);
    document.getElementById(`story-${id}`)?.focus();
  };
  const places = [...(data?.places || [])].sort((a, b) => a.label.localeCompare(b.label));

  return (
    <div className={`grid grid-cols-1 gap-4 items-start lg:grid-cols-[18rem_minmax(0,1fr)] ${open ? 'xl:grid-cols-[17rem_minmax(0,1fr)_20rem]' : ''}`}>
      <section aria-label="Map" className="lg:order-2 space-y-3 min-w-0">
        {error && <Alert>Could not load the map: {error} <button className="btn-text" onClick={retry}>Try again</button></Alert>}
        {!data && !error && <Skeleton label="Loading map" />}
        {data && (
          <>
            <WorldMap places={data.places} selected={filters.place} onSelect={onPlace} />
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
              <p className="meta">
                {data.mapped.toLocaleString()} of {data.total.toLocaleString()} stories have a known place. A story can count in several.
                <br />Circles are countries, diamonds are straits and corridors. Positions are approximate.
              </p>
              <label className="text-sm"><span className="label">Place</span>
                <select className="field" value={filters.place} onChange={(e) => onPlace(e.target.value)}>
                  <option value="">All stories</option>
                  {filters.place && !places.some((p) => p.label === filters.place) && <option value={filters.place}>{filters.place} (0)</option>}
                  {places.map((p) => <option key={p.label} value={p.label}>{p.label} ({p.count})</option>)}
                </select>
              </label>
            </div>
          </>
        )}
      </section>

      <section aria-label="Stories" className="lg:order-1 min-w-0 space-y-3">
        {stories.length > 0 && (
          <ul tabIndex={0} aria-label="Stories" className="rounded-lg border border-line bg-surface divide-y divide-line lg:max-h-[36rem] lg:overflow-y-auto">
            {stories.map((s) => {
              const severity = SEVERITY[s.severity];
              return (
                <li key={s.id} className={`p-4 space-y-2 border-l-2 ${open?.id === s.id ? 'border-l-accent bg-accent-soft' : 'border-l-transparent'}`}>
                  <h2 className="text-sm break-words"><button id={`story-${s.id}`} aria-current={open?.id === s.id || undefined} className="text-left hover:text-accent hover:underline underline-offset-4" onClick={() => setOpen(s)}>{s.headline}</button></h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <Status {...storyTrust(s)} />
                    {severity ? <Status {...severity} /> : <span className="meta">Routine</span>}
                    <span className="meta">Updated {day(s.last_updated)}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {children}
      </section>

      {open && (wide ? (
        <aside aria-label="Story details" className="order-3 rounded-lg border border-line bg-surface sticky top-6 max-h-[calc(100vh-3rem)] flex flex-col" onKeyDown={(e) => e.key === 'Escape' && close()}>
          <div className="flex items-start justify-between gap-3 p-4 border-b border-line">
            <h2 ref={heading} tabIndex={-1} className="min-w-0 pt-1 break-words outline-none">{open.headline}</h2>
            <button className="btn-icon" onClick={close} aria-label="Close details"><X className="w-5 h-5" /></button>
          </div>
          <div tabIndex={0} role="group" aria-label="Story details text" className="p-4 overflow-y-auto min-h-0"><StoryBody key={open.id} story={open} sources={sources} /></div>
          <div className="p-4 border-t border-line"><button className="btn btn-primary w-full" disabled={busy} onClick={() => onResearch(open)}>Research this story</button></div>
        </aside>
      ) : (
        <StoryDetail story={open} sources={sources} busy={busy} onClose={() => setOpen(null)} onResearch={() => { setOpen(null); onResearch(open); }} />
      ))}
    </div>
  );
};
