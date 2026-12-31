import type { AppConfig } from '../../config.ts';
import type { KyaDatabase } from '../../db/database.ts';
import {
  generateId,
  generateOpaqueSecret,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../core/crypto.ts';
import { conflict, forbidden, notFound, unauthorized } from '../../core/errors.ts';
import type { Role } from '../../core/validation.ts';
import type { AuditService } from '../audit/auditService.ts';

export interface AuthSessionResult {
  token: string;
  expiresAt: string;
  user: {
    id: string;
    email: string;
    displayName: string;
    role: Role;
  };
  organization: {
    id: string;
    name: string;
    domain: string;
    domainVerified: boolean;
    plan: string;
  };
}

export class AuthService {
  private readonly db: KyaDatabase;
  private readonly config: AppConfig;
  private readonly audit: AuditService;

  constructor(db: KyaDatabase, config: AppConfig, audit: AuditService) {
    this.db = db;
    this.config = config;
    this.audit = audit;
  }

  register(input: {
    email: string;
    password: string;
    displayName: string;
    organizationName: string;
    domain?: string;
    correlationId?: string;
  }): AuthSessionResult {
    const email = input.email.trim().toLowerCase();
    const existing = this.db.conn
      .prepare('SELECT id FROM users WHERE email = ?')
      .get(email) as { id: string } | undefined;
    if (existing) {
      throw conflict('An account with this email already exists.');
    }

    const now = new Date().toISOString();
    const userId = generateId('usr');
    const orgId = generateId('org');
    const sessionId = generateId('ses');
    const token = generateOpaqueSecret('kya_ses');
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs).toISOString();
    const passwordHash = hashPassword(input.password);
    const orgDomain = (input.domain || '').trim().toLowerCase();

    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `INSERT INTO organizations (
             id, name, domain, website, domain_verified, plan,
             auto_approve_max_risk, manual_review_threshold,
             require_domain_verification_for_prod, default_credential_ttl_days,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, 0, 'enterprise', 24, 50, 1, 180, ?, ?)`,
        )
        .run(
          orgId,
          input.organizationName.trim(),
          orgDomain,
          orgDomain ? `https://${orgDomain}` : '',
          now,
          now,
        );

      this.db.conn
        .prepare(
          `INSERT INTO users (id, email, display_name, password_hash, email_verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(userId, email, input.displayName.trim(), passwordHash, now, now);

      this.db.conn
        .prepare(
          `INSERT INTO organization_members (organization_id, user_id, role, created_at)
           VALUES (?, ?, 'owner', ?)`,
        )
        .run(orgId, userId, now);

      this.db.conn
        .prepare(
          `INSERT INTO sessions (id, user_id, organization_id, token_hash, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(sessionId, userId, orgId, tokenHash, expiresAt, now);

      this.audit.append({
        organizationId: orgId,
        actorId: userId,
        actorName: input.displayName.trim(),
        eventType: 'organization.created',
        previousState: 'none',
        newState: `active (owner=${email})`,
        correlationId: input.correlationId,
      });
    });

    return {
      token,
      expiresAt,
      user: { id: userId, email, displayName: input.displayName.trim(), role: 'owner' },
      organization: {
        id: orgId,
        name: input.organizationName.trim(),
        domain: orgDomain,
        domainVerified: false,
        plan: 'enterprise',
      },
    };
  }

  login(input: { email: string; password: string }): AuthSessionResult {
    const email = input.email.trim().toLowerCase();
    const row = this.db.conn
      .prepare(
        `SELECT u.id, u.email, u.display_name, u.password_hash,
                m.organization_id, m.role,
                o.name AS org_name, o.domain AS org_domain, o.domain_verified, o.plan
         FROM users u
         JOIN organization_members m ON m.user_id = u.id
         JOIN organizations o ON o.id = m.organization_id
         WHERE u.email = ?
         LIMIT 1`,
      )
      .get(email) as
      | {
          id: string;
          email: string;
          display_name: string;
          password_hash: string;
          organization_id: string;
          role: Role;
          org_name: string;
          org_domain: string;
          domain_verified: number;
          plan: string;
        }
      | undefined;

    if (!row || !verifyPassword(input.password, row.password_hash)) {
      throw unauthorized('Invalid email or password.');
    }

    const now = new Date().toISOString();
    const sessionId = generateId('ses');
    const token = generateOpaqueSecret('kya_ses');
    const tokenHash = sha256Hex(token);
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs).toISOString();

    this.db.conn
      .prepare(
        `INSERT INTO sessions (id, user_id, organization_id, token_hash, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(sessionId, row.id, row.organization_id, tokenHash, expiresAt, now);

    return {
      token,
      expiresAt,
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
      },
      organization: {
        id: row.organization_id,
        name: row.org_name,
        domain: row.org_domain,
        domainVerified: Boolean(row.domain_verified),
        plan: row.plan,
      },
    };
  }

  logout(rawToken: string | null): void {
    if (!rawToken) return;
    this.db.conn.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256Hex(rawToken));
  }

  addMember(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    email: string;
    displayName: string;
    password: string;
    role: Role;
    correlationId?: string;
  }) {
    if (input.role === 'owner') {
      throw forbidden('Cannot assign owner role via member creation.');
    }
    const email = input.email.trim().toLowerCase();
    const now = new Date().toISOString();

    return this.db.transaction(() => {
      const existing = this.db.conn
        .prepare('SELECT id FROM users WHERE email = ?')
        .get(email) as { id: string } | undefined;

      if (existing) {
        const alreadyMember = this.db.conn
          .prepare('SELECT role FROM organization_members WHERE organization_id = ? AND user_id = ?')
          .get(input.organizationId, existing.id);
        if (alreadyMember) {
          throw conflict('User is already a member of this organization.');
        }
        throw conflict('Email is already registered in another workspace.');
      }

      const userId = generateId('usr');
      this.db.conn
        .prepare(
          `INSERT INTO users (id, email, display_name, password_hash, email_verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`,
        )
        .run(userId, email, input.displayName.trim(), hashPassword(input.password), now, now);

      this.db.conn
        .prepare(
          `INSERT INTO organization_members (organization_id, user_id, role, created_at)
           VALUES (?, ?, ?, ?)`,
        )
        .run(input.organizationId, userId, input.role, now);

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'member.added',
        previousState: 'none',
        newState: `${email} (${input.role})`,
        correlationId: input.correlationId,
      });

      return { id: userId, email, displayName: input.displayName.trim(), role: input.role, createdAt: now };
    });
  }

  updateMemberRole(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    targetUserId: string;
    role: Role;
    correlationId?: string;
  }) {
    if (input.role === 'owner') {
      throw forbidden('Ownership transfer is not supported via role update.');
    }
    return this.db.transaction(() => {
      const target = this.db.conn
        .prepare(
          `SELECT m.role, u.email
           FROM organization_members m
           JOIN users u ON u.id = m.user_id
           WHERE m.organization_id = ? AND m.user_id = ?`,
        )
        .get(input.organizationId, input.targetUserId) as { role: Role; email: string } | undefined;

      if (!target) throw notFound('Organization member not found.');
      if (target.role === 'owner') throw forbidden('Cannot demote organization owner.');

      this.db.conn
        .prepare('UPDATE organization_members SET role = ? WHERE organization_id = ? AND user_id = ?')
        .run(input.role, input.organizationId, input.targetUserId);

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'member.role_updated',
        previousState: `${target.email} (${target.role})`,
        newState: `${target.email} (${input.role})`,
        correlationId: input.correlationId,
      });

      return { userId: input.targetUserId, role: input.role };
    });
  }
}
