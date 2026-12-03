import { useCallback, useEffect, useRef, useState } from 'react';
import { EventCluster, StoryMapData } from '../../types';
import { api } from '../../api/client';

export interface StoryFilters { q: string; severity: string; minScore: number; minOutlets: number; india: boolean; place: string; }
export const NO_FILTERS: StoryFilters = { q: '', severity: '', minScore: 0, minOutlets: 1, india: false, place: '' };
/** Filters as link text: only what differs from the default. Anything unreadable falls back to no filters. */
export const formatFilters = (f: StoryFilters) => (JSON.stringify(f) === JSON.stringify(NO_FILTERS) ? '' : JSON.stringify(f));
export const parseFilters = (text: string): StoryFilters => {
  try {
    const f = JSON.parse(text);
    return { q: String(f.q ?? '').slice(0, 200), severity: String(f.severity ?? ''), minScore: Number(f.minScore) || 0, minOutlets: Number(f.minOutlets) || 1, india: f.india === true, place: String(f.place ?? '').slice(0, 100) };
  } catch {
    return NO_FILTERS;
  }
};
const PAGE = 20;

const params = (f: StoryFilters) => ({
  q: f.q.trim() || undefined,
  severity: f.severity || undefined,
  minScore: f.minScore || undefined,
  minOutlets: f.minOutlets > 1 ? f.minOutlets : undefined,
  focus: f.india ? 'india' : undefined,
});

const query = (f: StoryFilters, offset: number) =>
  api.getClusters({
    ...params(f),
    place: f.place || undefined,
    outletsFirst: true,
    limit: PAGE,
    offset,
  });

export const useStories = (filters: StoryFilters, version: number) => {
  const [stories, setStories] = useState<EventCluster[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0); // only the newest query may write results
  const key = JSON.stringify(filters);

  const load = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    setLoadingMore(false);
    setError(null);
    try {
      const data = await query(JSON.parse(key), 0);
      if (id !== request.current) return;
      setStories(data);
      setHasMore(data.length === PAGE);
    } catch (err: any) {
      if (id === request.current) setError(err.message);
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [key]);

  const loadMore = async () => {
    const id = request.current;
    setLoadingMore(true);
    setError(null);
    try {
      const data = await query(filters, stories.length);
      if (id !== request.current) return;
      setStories((prev) => [...prev, ...data.filter((c) => !prev.some((p) => p.id === c.id))]);
      setHasMore(data.length === PAGE);
    } catch (err: any) {
      if (id === request.current) setError(err.message);
    } finally {
      if (id === request.current) setLoadingMore(false);
    }
  };

  useEffect(() => {
    request.current++; // a response for the previous filters must not land while we wait
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load, version]);

  return { stories, loading, loadingMore, hasMore, error, reload: load, loadMore };
};

/** Place counts for the current filters. The chosen place is left out, so the other places stay on the map. */
export const useStoryMap = (filters: StoryFilters, version: number) => {
  const [data, setData] = useState<StoryMapData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = JSON.stringify({ ...filters, place: '' });
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api.getStoryMap(params(JSON.parse(key)))
        .then((d) => { if (live) { setData(d); setError(null); } })
        .catch((err) => live && setError(err.message));
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [key, version, attempt]);
  return { data, error, retry: () => setAttempt((n) => n + 1) };
};
