import React, { useEffect, useState } from 'react';
import { EventCluster, Source } from '../../types';
import { api } from '../../api/client';
import { FactChecks } from '../FactChecks';
import { Alert, day, Dialog, Ext, plural, Status } from '../ui';
import { storyTrust } from './StoryRow';

interface Props { story: EventCluster; sources: Source[]; busy: boolean; onClose: () => void; onResearch: () => void; }

export const StoryBody: React.FC<{ story: EventCluster; sources: Source[] }> = ({ story, sources }) => {
  const [detail, setDetail] = useState<EventCluster | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    api.getClusterDetail(story.id).then((d) => live && setDetail(d)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [story.id]);

  const s = detail || story;
  const outlet = (id: string) => sources.find((x) => x.id === id)?.name || id;
  const places = [...(s.chokepoints || []), ...(s.key_actors || [])].join(', ');
  const single = (s.independent_origin_count || 1) < 2;

  return (
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Status {...storyTrust(s)} />
            <span className="meta">{s.region}, {s.severity}, video potential {Math.round(s.explainer_score)} of 100</span>
          </div>
          <p className="meta">{plural(s.article_count, 'report')} from {plural(s.source_count || 1, 'outlet')}{places && `. Places and people: ${places}`}</p>
          {s.summary && <p>{s.summary}</p>}
          {single && <p className="text-sm">Only one original report so far. Find a second before you treat it as fact.</p>}
          {!single && <p className="text-sm">Copies of the same agency story count as one report. Still attribute specific numbers and quotes.</p>}
        </div>
        {!!s.verification_checklist?.length && (
          <section>
            <h3>Coverage checks</h3>
            <ul className="mt-2 divide-y divide-line">
              {s.verification_checklist.map((c) => (
                <li key={c.id} className="py-2">
                  <Status label={`${c.passed ? 'Met' : 'Not met'}: ${c.label}`} tone={c.passed ? 'ok' : 'warn'} />
                  <p className="meta">{c.detail}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <FactChecks load={() => api.getFactChecks(story.id)} />
        <section>
          <h3>Reports{detail && ` (${plural(detail.articles?.length || 0, 'report')})`}</h3>
          {error && <Alert>Could not load the reports: {error}</Alert>}
          {!detail && !error && <p className="meta" role="status">Loading reports…</p>}
          <ul className="mt-2 divide-y divide-line">
            {detail?.articles?.map((a) => (
              <li key={a.id} className="py-3">
                <Ext href={a.url}>{a.title}</Ext>
                <p className="meta mt-1">{outlet(a.source_id)}, {day(a.published_at)}</p>
                {a.summary && <p className="mt-1 text-sm line-clamp-2">{a.summary}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
  );
};

export const StoryDetail: React.FC<Props> = ({ story, sources, busy, onClose, onResearch }) => (
  <Dialog title={story.headline} onClose={onClose} wide footer={<button className="btn btn-primary" disabled={busy} onClick={onResearch}>Research this story</button>}>
    <StoryBody key={story.id} story={story} sources={sources} />
  </Dialog>
);
