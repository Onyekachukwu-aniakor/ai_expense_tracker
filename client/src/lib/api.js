import axios from 'axios';

/**
 * One Axios instance for the whole app. Sign-in is an httpOnly `sid` cookie set
 * by the API, so there's no token to attach: `withCredentials` sends the cookie.
 */
export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20_000,
});

/** The API's error body is `{ error, code?, details? }` (server/src/middleware/error.js). */
export class ApiError extends Error {
  constructor(message, { status = 0, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  /** Validation details as `{ fieldName: message }`, e.g. `{ email: 'Enter a valid email address' }`. */
  get fieldErrors() {
    if (!Array.isArray(this.details)) return {};
    return Object.fromEntries(
      this.details.map((d) => [String(d.field ?? '').replace(/^(body|query|params)\./, ''), d.message]),
    );
  }
}

let onUnauthorized = () => {};
/** Called when any request comes back 401 (session expired or signed out elsewhere). */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const res = error.response;
    if (!res) {
      return Promise.reject(
        new ApiError(
          error.code === 'ECONNABORTED' ? 'The server took too long to respond' : "Can't reach the server. Is the API running?",
        ),
      );
    }
    const body = res.data && typeof res.data === 'object' ? res.data : {};
    const message = body.error ?? (res.status >= 500 ? 'Something went wrong on our side' : 'Request failed');
    if (res.status === 401) onUnauthorized();
    return Promise.reject(new ApiError(message, { status: res.status, code: body.code, details: body.details }));
  },
);

/** Copies server-side validation messages onto React Hook Form fields. Returns true if any matched. */
export function applyFieldErrors(err, setError, fields) {
  if (!(err instanceof ApiError)) return false;
  let matched = false;
  for (const [field, message] of Object.entries(err.fieldErrors)) {
    if (!fields || fields.includes(field)) {
      setError(field, { type: 'server', message });
      matched = true;
    }
  }
  return matched;
}
