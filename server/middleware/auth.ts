import type { NextFunction, Request, Response } from 'express';
import type { KyaDatabase } from '../db/database.ts';
import { sha256Hex } from '../core/crypto.ts';
import { forbidden, unauthorized } from '../core/errors.ts';
import type { Role } from '../core/validation.ts';

export const SESSION_COOKIE_NAME = 'kya_session';

export interface AuthContext {
  kind: 'session' | 'api_key';
  organizationId: string;
  userId: string | null;
  userEmail: string | null;
  userDisplayName: string | null;
  role: Role;
  apiKeyId?: string;
  apiKeyScopes?: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function isSafeMethod(method: string): boolean {
  return method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
}

function verifyCsrfForCookie(req: Request): boolean {
  if (isSafeMethod(req.method)) return true;
  if (req.header('x-requested-with') === 'KYA-Web') return true;
  const origin = req.header('origin');
  const host = req.header('x-forwarded-host') || req.header('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function createAuthMiddleware(db: KyaDatabase) {
  const requireAuth = (req: Request, _res: Response, next: NextFunction): void => {
    const authHeader = req.header('authorization');
    let rawToken: string | null = null;
    let usedCookie = false;

    if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
      rawToken = authHeader.slice(7).trim();
    } else {
      const cookies = parseCookies(req.header('cookie'));
      if (cookies[SESSION_COOKIE_NAME]) {
        rawToken = cookies[SESSION_COOKIE_NAME];
        usedCookie = true;
      }
    }

    if (!rawToken) {
      next(unauthorized('Missing authentication token or session.'));
      return;
    }

    if (usedCookie && !verifyCsrfForCookie(req)) {
      next(forbidden('CSRF check failed for cookie-authenticated mutation.'));
      return;
    }

    const tokenHash = sha256Hex(rawToken);
    const row = db.conn
      .prepare(
        `SELECT s.id AS session_id, s.expires_at, s.user_id, s.organization_id,
                u.email, u.display_name, m.role
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         JOIN organization_members m ON m.user_id = s.user_id AND m.organization_id = s.organization_id
         WHERE s.token_hash = ?`,
      )
      .get(tokenHash) as
      | {
          session_id: string;
          expires_at: string;
          user_id: string;
          organization_id: string;
          email: string;
          display_name: string;
          role: Role;
        }
      | undefined;

    if (!row) {
      next(unauthorized('Invalid or revoked session.'));
      return;
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.conn.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      next(unauthorized('Session has expired. Please sign in again.'));
      return;
    }

    req.auth = {
      kind: 'session',
      organizationId: row.organization_id,
      userId: row.user_id,
      userEmail: row.email,
      userDisplayName: row.display_name,
      role: row.role,
    };
    next();
  };

  const requireRole = (...allowed: Role[]) => {
    return (req: Request, _res: Response, next: NextFunction): void => {
      if (!req.auth) {
        next(unauthorized());
        return;
      }
      if (!allowed.includes(req.auth.role)) {
        next(forbidden(`Requires one of roles: ${allowed.join(', ')}`));
        return;
      }
      next();
    };
  };

  const requireApiKeyOrSession = (requiredScope: string) => {
    return (req: Request, res: Response, next: NextFunction): void => {
      const apiKeyHeader = req.header('x-api-key');
      const authHeader = req.header('authorization');
      const bearerKey =
        authHeader && authHeader.toLowerCase().startsWith('bearer kya_live_')
          ? authHeader.slice(7).trim()
          : null;
      const rawKey = apiKeyHeader?.trim() || bearerKey;

      if (rawKey) {
        const keyHash = sha256Hex(rawKey);
        const keyRow = db.conn
          .prepare(
            `SELECT id, organization_id, scopes_json, status, name
             FROM api_keys
             WHERE key_hash = ?`,
          )
          .get(keyHash) as
          | {
              id: string;
              organization_id: string;
              scopes_json: string;
              status: string;
              name: string;
            }
          | undefined;

        if (!keyRow || keyRow.status !== 'active') {
          next(unauthorized('Invalid or revoked API key.'));
          return;
        }

        const scopes = JSON.parse(keyRow.scopes_json) as string[];
        if (!scopes.includes(requiredScope) && !scopes.includes('*')) {
          next(forbidden(`API key is missing required scope: ${requiredScope}`));
          return;
        }

        db.conn
          .prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?')
          .run(new Date().toISOString(), keyRow.id);

        req.auth = {
          kind: 'api_key',
          organizationId: keyRow.organization_id,
          userId: null,
          userEmail: null,
          userDisplayName: `API Key: ${keyRow.name}`,
          role: 'integrator',
          apiKeyId: keyRow.id,
          apiKeyScopes: scopes,
        };
        next();
        return;
      }

      requireAuth(req, res, next);
    };
  };

  return { requireAuth, requireRole, requireApiKeyOrSession };
}

export const REVIEWER_ROLES: Role[] = ['owner', 'admin', 'security_officer'];
export const ADMIN_ROLES: Role[] = ['owner', 'admin'];
export const WRITER_ROLES: Role[] = ['owner', 'admin', 'security_officer', 'developer'];
