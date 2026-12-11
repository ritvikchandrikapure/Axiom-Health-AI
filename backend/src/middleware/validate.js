import { badRequest } from '../utils/httpErrors.js';

/** validate({ body, query, params }) -> parsed values on req.validated.{body,query,params}. */
export const validate = (schemas) => (req, _res, next) => {
  const validated = {};
  const issues = [];
  for (const location of ['params', 'query', 'body']) {
    const schema = schemas[location];
    if (!schema) continue;
    const result = schema.safeParse(req[location] ?? {});
    if (result.success) validated[location] = result.data;
    else issues.push(...result.error.issues.map((i) => ({ location, field: i.path.join('.'), message: i.message })));
  }
  if (issues.length) return next(badRequest('Please correct the highlighted fields', issues, 'VALIDATION_ERROR'));
  req.validated = validated;
  return next();
};
