import type { NextFunction, Request, Response } from 'express';
import { generateId } from '../core/crypto.ts';
import { logger } from '../core/logger.ts';

declare global {
  namespace Express {
    interface Request {
      correlationId?: string;
    }
  }
}

export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.header('x-request-id');
  const correlationId =
    incoming && /^[a-zA-Z0-9_-]{6,64}$/.test(incoming) ? incoming : generateId('req');
  req.correlationId = correlationId;
  res.setHeader('X-Request-Id', correlationId);

  const startedAt = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api/')) {
      logger.info('http_request', {
        correlationId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - startedAt,
      });
    }
  });
  next();
}
