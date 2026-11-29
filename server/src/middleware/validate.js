import { HttpError } from '../utils/HttpError.js';

/**
 * Validates request parts with Zod schemas.
 *   validate({ body: schema, query: schema, params: schema })
 * Parsed values go to req.body and req.valid.query / req.valid.params
 * (Express 5 makes req.query read-only).
 */
export const validate = (schemas) => (req, _res, next) => {
  req.valid = req.valid ?? {};
  for (const part of ['params', 'query', 'body']) {
    const schema = schemas[part];
    if (!schema) continue;
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      throw new HttpError(400, 'Validation failed', {
        code: 'VALIDATION_ERROR',
        details: result.error.issues.map((i) => ({ field: [part, ...i.path].join('.'), message: i.message })),
      });
    }
    if (part === 'body') req.body = result.data;
    req.valid[part] = result.data;
  }
  next();
};
