import { useCallback, useEffect, useRef, useState } from 'react';
import { EventCluster } from '../../types';
import { api } from '../../api/client';

export interface StoryFilters { q: string; severity: string; minScore: number; minOutlets: number; india: boolean; }
export const NO_FILTERS: StoryFilters = { q: '', severity: '', minScore: 0, minOutlets: 1, india: false };
/** Filters as link text: only what differs from the default. Anything unreadable falls back to no filters. */
export const formatFilters = (f: StoryFilters) => (JSON.stringify(f) === JSON.stringify(NO_FILTERS) ? '' : JSON.stringify(f));
export const parseFilters = (text: string): StoryFilters => {
  try {
    const f = JSON.parse(text);
    return { q: String(f.q ?? '').slice(0, 200), severity: String(f.severity ?? ''), minScore: Number(f.minScore) || 0, minOutlets: Number(f.minOutlets) || 1, india: f.india === true };
  } catch {
    return NO_FILTERS;
  }
};
const PAGE = 20;

const query = (f: StoryFilters, offset: number) =>
  api.getClusters({
    q: f.q.trim() || undefined,
    severity: f.severity || undefined,
    minScore: f.minScore || undefined,
    minOutlets: f.minOutlets > 1 ? f.minOutlets : undefined,
    focus: f.india ? 'india' : undefined,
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
