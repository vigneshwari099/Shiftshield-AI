import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  AuthSessionUser,
  CanonicalRole,
  normalizeUserRole,
  UserRole,
} from '../../src/shared/types';
import type { ShiftShieldDatabase } from '../db';

/**
 * Genuine Server-Side Authentication & Session Management for ShiftShield AI.
 *
 * Security properties:
 * - Password hashing via Node crypto.scryptSync with 16-byte random salt and timingSafeEqual verification.
 * - Server-side session table (`auth_sessions`) for immediate logout revocation and demo usage limits.
 * - HMAC-SHA256 signed session tokens using process.env.SESSION_SECRET or an ephemeral CSPRNG secret.
 * - Supports both HttpOnly cookies (SameSite=None; Secure; Partitioned on HTTPS/proxy, Lax on plain local HTTP)
 *   and in-memory Authorization: Bearer tokens.
 * - Enforces CSRF Origin / X-Requested-With checks on cookie-authenticated write routes.
 * - Strictly separates Live sessions (isDemo = false) from isolated Demo sessions (isDemo = true).
 */

export const SESSION_COOKIE_NAME = 'shiftshield_session';
export const DEMO_NON_LOGINABLE_HASH = '!DEMO_IDENTITY_NO_PASSWORD!';
const EPHEMERAL_DEV_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
export const MIN_PRODUCTION_SESSION_SECRET_LENGTH = 32;
export const MIN_PRODUCTION_BOOTSTRAP_PASSWORD_LENGTH = 12;

const PLACEHOLDER_SECRET_PATTERNS = [
  /^replace_with/i,
  /^change_me/i,
  /^your_/i,
  /^my_/i,
  /^example/i,
  /^default/i,
  /^secret$/i,
  /^password$/i,
];

export function isWeakOrPlaceholderSecret(value: string | undefined | null, minLength: number): boolean {
  const trimmed = value?.trim() || '';
  if (trimmed.length < minLength) return true;
  return PLACEHOLDER_SECRET_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function isProductionMode(): boolean {
  return (process.env.NODE_ENV || '').trim().toLowerCase() === 'production';
}

export function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (isProductionMode()) {
    if (isWeakOrPlaceholderSecret(configured, MIN_PRODUCTION_SESSION_SECRET_LENGTH)) {
      throw new Error(
        `FATAL SECURITY CONFIG: SESSION_SECRET must be set to a strong non-placeholder value (at least ${MIN_PRODUCTION_SESSION_SECRET_LENGTH} characters) when NODE_ENV=production.`
      );
    }
    return configured!;
  }
  return configured || EPHEMERAL_DEV_SESSION_SECRET;
}

/**
 * Validates mandatory production security invariants before serving traffic.
 * Fails securely (throws) if SESSION_SECRET is missing/weak or if no live Administrator
 * account exists in production without valid bootstrap credentials.
 */
export function validateProductionSecurityConfig(hasExistingLiveAdmin: boolean): void {
  if (!isProductionMode()) {
    return;
  }
  // Enforces strong SESSION_SECRET (throws if missing, placeholder, or < 32 chars)
  getSessionSecret();

  if (!hasExistingLiveAdmin) {
    throw new Error(
      'FATAL SECURITY CONFIG: No active live Administrator account exists in production. Configure ADMIN_BOOTSTRAP_EMAIL and a strong ADMIN_BOOTSTRAP_PASSWORD (at least 12 characters) in server environment secrets before starting in production.'
    );
  }
}

const LIVE_SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
const DEMO_SESSION_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
export const DEMO_MAX_AI_REQUESTS = 50;

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

interface SignedSessionPayload {
  sid: string;
  userId: string;
  employeeId: string;
  email: string;
  name: string;
  role: CanonicalRole;
  badgeCode: string;
  department: string;
  productionLine: string;
  shiftLabel: string;
  facilityArea: string;
  isDemo: boolean;
  demoNamespace: string | null;
  iat: number;
  exp: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthSessionUser;
  authSource?: 'bearer' | 'cookie';
}

export function hashPassword(plainPassword: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto
    .scryptSync(plainPassword, salt, SCRYPT_KEYLEN, {
      N: SCRYPT_N,
      r: SCRYPT_R,
      p: SCRYPT_P,
    })
    .toString('hex');
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived}`;
}

export function verifyPassword(plainPassword: string, storedHash: string): boolean {
  if (!plainPassword || !storedHash || storedHash === DEMO_NON_LOGINABLE_HASH) {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const n = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }

  try {
    const derived = crypto.scryptSync(plainPassword, salt, expectedHex.length / 2, {
      N: n,
      r,
      p,
    });
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input: string): string {
  return Buffer.from(input, 'utf8').toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signSegment(payloadBase64: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(payloadBase64).digest('base64url');
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  return false;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  token: string,
  maxAgeMs: number
): void {
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const https = isHttpsRequest(req);
  const directives = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (https) {
    directives.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    directives.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', directives.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const directives = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (https) {
    directives.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    directives.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', directives.join('; '));
}

export function createPersistedSession(
  db: ShiftShieldDatabase,
  input: {
    userId: string;
    employeeId: string;
    email: string;
    name: string;
    role: UserRole | CanonicalRole;
    badgeCode: string;
    department: string;
    productionLine: string;
    shiftLabel: string;
    facilityArea: string;
    isDemo: boolean;
    demoNamespace?: string | null;
  }
): { token: string; session: AuthSessionUser; ttlMs: number } {
  const now = Date.now();
  const ttlMs = input.isDemo ? DEMO_SESSION_TTL_MS : LIVE_SESSION_TTL_MS;
  const exp = now + ttlMs;
  const canonicalRole = normalizeUserRole(input.role);
  const sessionId = `SES-${crypto.randomBytes(12).toString('hex')}`;
  const demoNamespace = input.isDemo
    ? input.demoNamespace?.trim() || `DEMO-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
    : null;

  db.createAuthSession({
    id: sessionId,
    userId: input.userId,
    role: canonicalRole,
    isDemo: input.isDemo,
    demoNamespace,
    expiresAt: new Date(exp).toISOString(),
  });

  const payload: SignedSessionPayload = {
    sid: sessionId,
    userId: input.userId,
    employeeId: input.employeeId,
    email: input.email,
    name: input.name,
    role: canonicalRole,
    badgeCode: input.badgeCode,
    department: input.department,
    productionLine: input.productionLine,
    shiftLabel: input.shiftLabel,
    facilityArea: input.facilityArea,
    isDemo: input.isDemo,
    demoNamespace,
    iat: now,
    exp,
  };

  const payloadEncoded = base64UrlEncode(JSON.stringify(payload));
  const signature = signSegment(payloadEncoded);
  const token = `${payloadEncoded}.${signature}`;

  const session: AuthSessionUser = {
    sessionId,
    userId: input.userId,
    employeeId: input.employeeId,
    email: input.email,
    name: input.name,
    role: canonicalRole,
    badgeCode: input.badgeCode,
    department: input.department,
    productionLine: input.productionLine,
    shiftLabel: input.shiftLabel,
    facilityArea: input.facilityArea,
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(exp).toISOString(),
    demoMode: input.isDemo,
    isDemo: input.isDemo,
    demoNamespace,
  };

  return { token, session, ttlMs };
}

export function verifySignedTokenStateless(token: string | null | undefined): AuthSessionUser | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;

  const [payloadEncoded, providedSig] = parts;
  if (!payloadEncoded || !providedSig) return null;

  const expectedSig = signSegment(payloadEncoded);
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(payloadEncoded)) as Partial<SignedSessionPayload>;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    if (!parsed.userId || !parsed.name || !parsed.role) {
      return null;
    }
    const canonicalRole = normalizeUserRole(parsed.role);
    const isDemo = Boolean(parsed.isDemo);
    return {
      sessionId: parsed.sid || undefined,
      userId: parsed.userId,
      employeeId: parsed.employeeId || parsed.badgeCode || parsed.userId,
      email: parsed.email || '',
      name: parsed.name,
      role: canonicalRole,
      badgeCode: parsed.badgeCode || parsed.employeeId || '',
      department: parsed.department || 'Operations',
      productionLine: parsed.productionLine || parsed.facilityArea || 'Production Floor',
      shiftLabel: parsed.shiftLabel || '',
      facilityArea: parsed.facilityArea || parsed.productionLine || '',
      issuedAt: new Date(parsed.iat || Date.now()).toISOString(),
      expiresAt: new Date(parsed.exp).toISOString(),
      demoMode: isDemo,
      isDemo,
      demoNamespace: parsed.demoNamespace ?? null,
    };
  } catch {
    return null;
  }
}

export function verifyActiveSession(
  db: ShiftShieldDatabase,
  token: string | null | undefined
): AuthSessionUser | null {
  const user = verifySignedTokenStateless(token);
  if (!user) return null;

  // Enforce server-side revocation & active user status
  if (user.sessionId) {
    const row = db.getActiveAuthSession(user.sessionId);
    if (!row) return null;
    if (Date.now() > Date.parse(row.expiresAt)) return null;
  }

  // If this user exists in the users table, ensure the account is still active
  const dbUser = db.getUserById(user.userId);
  if (dbUser && dbUser.status !== 'active') {
    return null;
  }

  return user;
}

export function extractRequestToken(req: Request): {
  token: string | null;
  source: 'bearer' | 'cookie' | null;
} {
  const header = req.headers.authorization;
  if (header && typeof header === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (match && match[1].trim()) {
      return { token: match[1].trim(), source: 'bearer' };
    }
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return { token: cookies[SESSION_COOKIE_NAME], source: 'cookie' };
  }
  return { token: null, source: null };
}

export function isSafeOriginForCookieMutation(req: Request): boolean {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with']) {
    return true;
  }
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) {
    return false;
  }
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function isSameHostOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader) {
    // Non-browser clients (e.g., Node WebSocket tests) may omit Origin
    return true;
  }
  if (!hostHeader) return false;
  try {
    const parsedOrigin = new URL(originHeader);
    return parsedOrigin.host === hostHeader.split(',')[0].trim();
  } catch {
    return false;
  }
}

export function canActorAccessHandover(
  db: ShiftShieldDatabase,
  actor: {
    userId?: string;
    role: UserRole | CanonicalRole | string;
    isDemo?: boolean;
    demoNamespace?: string | null;
  },
  handover: {
    isDemo?: boolean;
    demoSessionId?: string | null;
    shiftId?: string | null;
    outgoingEmployeeId?: string | null;
    incomingEmployeeId?: string | null;
    supervisorId?: string | null;
  }
): boolean {
  const userIsDemo = Boolean(actor.isDemo);
  if (Boolean(handover.isDemo) !== userIsDemo) {
    return false;
  }
  if (userIsDemo && actor.demoNamespace && handover.demoSessionId && handover.demoSessionId !== actor.demoNamespace) {
    return false;
  }

  const role = normalizeUserRole(String(actor.role));
  if (role === UserRole.ADMIN) {
    return true;
  }
  if (role === UserRole.SUPERVISOR) {
    if (!handover.supervisorId || handover.supervisorId === actor.userId) {
      return true;
    }
    if (handover.shiftId && actor.userId) {
      const shift = db.getShiftById(handover.shiftId);
      if (shift && shift.supervisorId === actor.userId) return true;
    }
    return false;
  }

  // Employee: must be assigned as outgoing or incoming employee on the handover or its shift
  if (actor.userId && (handover.outgoingEmployeeId === actor.userId || handover.incomingEmployeeId === actor.userId)) {
    return true;
  }
  if (handover.shiftId && actor.userId) {
    const shift = db.getShiftById(handover.shiftId);
    if (shift && (shift.outgoingEmployeeId === actor.userId || shift.incomingEmployeeId === actor.userId)) {
      return true;
    }
  }
  return false;
}

export function createRequireAuthMiddleware(db: ShiftShieldDatabase) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { token, source } = extractRequestToken(req);
    const user = verifyActiveSession(db, token);
    if (!user) {
      db.recordUnauthorizedRejection({
        handoverId: typeof req.params?.id === 'string' ? req.params.id : null,
        actorRole: 'unauthenticated',
        actorName: 'Unauthenticated Caller',
        attemptedAction: `${req.method} ${req.originalUrl}`,
        reason: 'Missing, expired, or revoked authentication session.',
      });
      res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
      });
      return;
    }

    if (source === 'cookie' && !isSafeOriginForCookieMutation(req)) {
      res.status(403).json({
        error: 'Cross-site request rejected. Include a valid same-origin request header.',
      });
      return;
    }

    req.authUser = user;
    req.authSource = source ?? 'bearer';
    next();
  };
}

export function createRequireRoleMiddleware(
  db: ShiftShieldDatabase,
  allowedRoles: Array<UserRole | CanonicalRole>,
  options?: { disallowDemo?: boolean }
) {
  const normalizedAllowed = allowedRoles.map((r) => normalizeUserRole(r));

  return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { token, source } = extractRequestToken(req);
    const user = verifyActiveSession(db, token);
    if (!user) {
      db.recordUnauthorizedRejection({
        handoverId: typeof req.params?.id === 'string' ? req.params.id : null,
        actorRole: 'unauthenticated',
        actorName: 'Unauthenticated Caller',
        attemptedAction: `${req.method} ${req.originalUrl}`,
        reason: 'Missing, expired, or revoked session on protected role endpoint.',
      });
      res.status(401).json({
        error: 'Authentication required for this protected endpoint.',
      });
      return;
    }

    if (source === 'cookie' && !isSafeOriginForCookieMutation(req)) {
      res.status(403).json({
        error: 'Cross-site request rejected.',
      });
      return;
    }

    const userRole = normalizeUserRole(user.role);
    if (!normalizedAllowed.includes(userRole)) {
      db.recordUnauthorizedRejection({
        handoverId: typeof req.params?.id === 'string' ? req.params.id : null,
        actorRole: userRole,
        actorName: user.name,
        attemptedAction: `${req.method} ${req.originalUrl}`,
        reason: `Role '${userRole}' is not authorized. Required: ${normalizedAllowed.join(', ')}.`,
      });
      res.status(403).json({
        error: `Forbidden: role '${userRole}' is not authorized to perform this action.`,
      });
      return;
    }

    if (options?.disallowDemo && user.isDemo) {
      db.recordUnauthorizedRejection({
        handoverId: typeof req.params?.id === 'string' ? req.params.id : null,
        actorRole: `demo:${userRole}`,
        actorName: user.name,
        attemptedAction: `${req.method} ${req.originalUrl}`,
        reason: 'Demo sessions cannot modify live operational or administrative records.',
      });
      res.status(403).json({
        error: 'Demo Workspace sessions are isolated and cannot perform live administrative mutations.',
      });
      return;
    }

    req.authUser = user;
    req.authSource = source ?? 'bearer';
    next();
  };
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix?: string;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const identifier =
      options.keyPrefix === 'login' && typeof req.body?.identifier === 'string'
        ? req.body.identifier.trim().toLowerCase().slice(0, 80)
        : '';
    const key = `${options.keyPrefix || 'api'}:${req.ip || 'local'}:${identifier}`;
    const now = Date.now();
    const existing = hits.get(key);

    if (!existing || now > existing.resetAt) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait briefly before retrying.',
      });
      return;
    }
    next();
  };
}
