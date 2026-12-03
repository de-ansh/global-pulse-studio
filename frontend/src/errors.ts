/** An API failure in words a person can act on. `status` is for code; it is never shown. */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const FALLBACK: Record<number, string> = {
  401: 'You are signed out. Sign in again.',
  403: 'You do not have permission to do that.',
  404: 'This no longer exists. Someone may have deleted it.',
  409: 'Someone else changed this in the meantime. Reload and try again.',
  413: 'That file is too large.',
  429: 'Too many requests. Wait a minute and try again.',
};

/** Uses the server's own explanation when it sent one, never raw HTML or JSON. */
export const errorMessage = (status: number, body: string): string => {
  try {
    const { detail, message } = JSON.parse(body);
    if (typeof detail === 'string' && detail) return detail;
    // FastAPI validation errors: name the field, not the internals.
    if (Array.isArray(detail) && detail[0]?.msg) return `Check ${String(detail[0].loc?.at(-1) ?? 'the form').replace(/_/g, ' ')}: ${detail[0].msg}.`;
    if (typeof message === 'string' && message) return message;
  } catch {
    // not JSON
  }
  return FALLBACK[status] ?? (status >= 500 ? 'The server had a problem. Try again in a moment.' : 'That did not work. Try again.');
};
