/** View state kept after "?" in the hash, so a refresh or shared link lands in the same place. */
export const readParam = (hash: string, key: string): string | null => new URLSearchParams(hash.split('?')[1] ?? '').get(key);

export const withParam = (hash: string, key: string, value: string | null): string => {
  const [path, query] = hash.split('?');
  const params = new URLSearchParams(query ?? '');
  if (value === null) params.delete(key);
  else params.set(key, value);
  return params.size ? `${path}?${params}` : path;
};
