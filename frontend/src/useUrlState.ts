import { useEffect, useState } from 'react';
import { readParam, withParam } from './url';

/** useState mirrored in the link. Screens must use different keys: both briefly see the old link when switching. */
export const useUrlState = (key: string, initial: string) => {
  const [value, setValue] = useState(() => readParam(window.location.hash, key) ?? initial);
  useEffect(() => {
    const read = () => setValue(readParam(window.location.hash, key) ?? initial);
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [key, initial]);
  useEffect(() => {
    // Waits for typing to pause: browsers limit how often the address may change.
    const t = setTimeout(() => {
      const next = withParam(window.location.hash, key, value === initial ? null : value);
      if (next !== window.location.hash) window.history.replaceState(null, '', next || '#');
    }, 300);
    return () => clearTimeout(t);
  }, [key, initial, value]);
  return [value, setValue] as const;
};
