import type { Request } from 'express';
import {
  AuthenticatedRequest,
  clearSessionCookie,
  createPersistedSession,
  createRateLimiter,
  createRequireAuthMiddleware,
  createRequireRoleMiddleware,
  DEMO_MAX_AI_REQUESTS,
  DEMO_NON_LOGINABLE_HASH,
  extractRequestToken,
  hashPassword,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyActiveSession,
  verifyPassword,
  verifySignedTokenStateless,
} from './authService';

export {
  clearSessionCookie,
  createPersistedSession,
  createRateLimiter,
  createRequireAuthMiddleware,
  createRequireRoleMiddleware,
  DEMO_MAX_AI_REQUESTS,
  DEMO_NON_LOGINABLE_HASH,
  extractRequestToken,
  hashPassword,
  parseCookieHeader,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyActiveSession,
  verifyPassword,
};
export type { AuthenticatedRequest };

export function verifySessionToken(token: string | null | undefined) {
  return verifySignedTokenStateless(token);
}

export function extractBearerToken(req: Request): string | null {
  return extractRequestToken(req).token;
}
