import type { RequestHandler } from 'express';
import type { z } from 'zod';

export function validateBody<TSchema extends z.ZodTypeAny>(
  schema: TSchema
): RequestHandler {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid request payload.',
        details: parsed.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message
        }))
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}
