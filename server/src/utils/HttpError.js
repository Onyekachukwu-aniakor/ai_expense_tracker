// Throw from anywhere in a request: Express 5 forwards async errors to
// middleware/error.js, which turns this into `{ error, code?, details? }` JSON.
export class HttpError extends Error {
  constructor(status, message, { code, details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);
