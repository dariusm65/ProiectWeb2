import type { RequestHandler } from 'express';
import {
  buildCsrfCookieOptions,
  createCsrfPair,
  CSRF_COOKIE_NAME,
  verifyCsrfPair
} from '../auth/cookies.js';
import type { AppConfig } from '../config.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function issueCsrfHandler(config: AppConfig): RequestHandler {
  return (req, res) => {
    const { nonce, csrfToken } = createCsrfPair(config.csrfSecret);
    res.cookie(CSRF_COOKIE_NAME, nonce, buildCsrfCookieOptions(config.cookieSecure && req.secure));
    res.status(200).json({ csrfToken });
  };
}

export function requireCsrf(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    const cookieNonce = req.cookies?.[CSRF_COOKIE_NAME] as string | undefined;
    const headerToken = req.get('X-CSRF-Token') ?? undefined;

    if (!verifyCsrfPair(cookieNonce, headerToken, config.csrfSecret)) {
      res.status(403).json({
        error: 'Invalid or missing CSRF token. Refresh the page and try again.'
      });
      return;
    }

    next();
  };
}
