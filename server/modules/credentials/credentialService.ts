import type { AppConfig } from '../../config.ts';
import type { KyaDatabase } from '../../db/database.ts';
import {
  generateCredentialId,
  signEd25519Jws,
  verifyEd25519Jws,
} from '../../core/crypto.ts';
import { badRequest, notFound, unprocessable } from '../../core/errors.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { DeveloperService } from '../developers/developerService.ts';
import type { KeyService } from '../keys/keyService.ts';

export interface VerificationChecks {
  issuerAuthenticity: boolean;
  signatureIntegrity: boolean;
  notExpired: boolean;
  notRevoked: boolean;
  agentIdentifierMatches: boolean;
  credentialVersionMatches: boolean;
}

export interface VerificationResultDto {
  credentialId: string | null;
  kyaAgentId: string | null;
  agentName: string | null;
  agentVersion: string | null;
  credentialVersion: number | null;
  issuer: string | null;
  algorithm: string | null;
  kid: string | null;
  effectiveStatus: string;
  trusted: boolean;
  checks: VerificationChecks;
  failureReasons: string[];
  checkedAt: string;
  scopeNotice: string;
}

const SCOPE_NOTICE =
  'Credential verification attests to the Ed25519-signed identity and risk posture recorded at issuance time. It does not guarantee future runtime behavior.';

export class CredentialService {
  private readonly db: KyaDatabase;
  private readonly config: AppConfig;
  private readonly keys: KeyService;
  private readonly audit: AuditService;
  private readonly developers: DeveloperService;

  constructor(
    db: KyaDatabase,
    config: AppConfig,
    keys: KeyService,
    audit: AuditService,
    developers: DeveloperService,
  ) {
    this.db = db;
    this.config = config;
    this.keys = keys;
    this.audit = audit;
    this.developers = developers;
  }

  issueCredential(input: {
    organizationId: string;
    agentId: string;
    issuerUserId: string | null;
    issuerUserName: string;
    verificationLevel: 'standard' | 'restricted' | 'enhanced';
    ttlDays?: number;
    overrideReason?: string;
    correlationId?: string;
  }) {
    const issued = this.db.transaction(() => {
      const agent = this.db.conn
        .prepare('SELECT * FROM agents WHERE id = ? AND organization_id = ?')
        .get(input.agentId, input.organizationId) as Record<string, unknown> | undefined;
      if (!agent) throw notFound('Agent not found.');

      const org = this.db.conn
        .prepare('SELECT name, default_credential_ttl_days FROM organizations WHERE id = ?')
        .get(input.organizationId) as { name: string; default_credential_ttl_days: number };

      const blockedStatuses = new Set(['rejected', 'suspended', 'revoked']);
      if (blockedStatuses.has(String(agent.status))) {
        throw unprocessable(
          `Cannot issue credential for an agent with status "${String(agent.status)}".`,
        );
      }

      const latestAssessment = this.db.conn
        .prepare(
          `SELECT id, policy_version, total_score, classification, critical_override
           FROM risk_assessments
           WHERE agent_id = ? AND organization_id = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(input.agentId, input.organizationId) as
        | {
            id: string;
            policy_version: string;
            total_score: number;
            classification: string;
            critical_override: number;
          }
        | undefined;

      if (!latestAssessment) {
        throw unprocessable('Agent must complete a deterministic risk assessment before issuance.');
      }

      if (Boolean(latestAssessment.critical_override) && input.verificationLevel !== 'restricted') {
        throw unprocessable(
          'Agents with critical deterministic findings may only receive "restricted" credentials with an explicit override justification.',
        );
      }
      if (
        Boolean(latestAssessment.critical_override) &&
        (!input.overrideReason || input.overrideReason.trim().length < 10)
      ) {
        throw badRequest(
          'Critical-risk restricted credential issuance requires overrideReason (10+ characters).',
        );
      }
      if (!Boolean(agent.identity_verified) && input.verificationLevel === 'enhanced') {
        throw unprocessable(
          'Enhanced credentials require verified agent ownership identity.',
        );
      }

      const prevVersionRow = this.db.conn
        .prepare(
          'SELECT MAX(credential_version) AS max_ver FROM credentials WHERE agent_id = ?',
        )
        .get(input.agentId) as { max_ver: number | null };
      const credentialVersion = (prevVersionRow.max_ver ?? 0) + 1;

      const ttlDays = Math.max(
        1,
        Math.min(730, input.ttlDays ?? org.default_credential_ttl_days ?? 180),
      );
      const id = generateCredentialId();
      const issuedAt = new Date().toISOString();
      const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

      const payload: Record<string, unknown> = {
        jti: id,
        iss: this.config.issuerId,
        sub: String(agent.kya_id),
        agentId: String(agent.id),
        agentName: String(agent.name),
        agentVersion: String(agent.version),
        credentialVersion,
        ownerLabel: `${String(agent.developer_name)} (${org.name})`,
        verificationLevel: input.verificationLevel,
        riskClassification: latestAssessment.classification,
        riskScore: latestAssessment.total_score,
        riskPolicyVersion: latestAssessment.policy_version,
        assessmentId: latestAssessment.id,
        iat: issuedAt,
        exp: expiresAt,
      };

      const activeKey = this.keys.getActiveSigningKey();
      const signed = signEd25519Jws(activeKey.kid, activeKey.privateKeyPem, payload);

      this.db.conn
        .prepare(
          `INSERT INTO credentials (
             id, organization_id, agent_id, kya_agent_id, agent_name, agent_version,
             credential_version, issuer, owner_label, verification_level,
             risk_classification, risk_score, risk_policy_version, status,
             issued_at, expires_at, issued_by_user_id, kid, algorithm,
             canonical_hash, jws_token, payload_json, created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, 'EdDSA', ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          String(agent.id),
          String(agent.kya_id),
          String(agent.name),
          String(agent.version),
          credentialVersion,
          this.config.issuerId,
          String(payload.ownerLabel),
          input.verificationLevel,
          latestAssessment.classification,
          latestAssessment.total_score,
          latestAssessment.policy_version,
          issuedAt,
          expiresAt,
          input.issuerUserId,
          activeKey.kid,
          signed.canonicalHash,
          signed.jws,
          JSON.stringify(payload),
          issuedAt,
          issuedAt,
        );

      this.audit.append({
        organizationId: input.organizationId,
        agentId: String(agent.id),
        actorId: input.issuerUserId,
        actorName: input.issuerUserName,
        eventType: 'credential.issued',
        previousState: credentialVersion > 1 ? `v${credentialVersion - 1}` : 'none',
        newState: `${id} (v${credentialVersion}, level=${input.verificationLevel}, alg=EdDSA, kid=${activeKey.kid})`,
        evidenceRef: `credential://${id}`,
        correlationId: input.correlationId,
      });

      return this.getById(id, input.organizationId);
    });

    void this.developers.dispatchEvent(input.organizationId, 'credential.issued', {
      credentialId: issued.id,
      kyaAgentId: issued.kyaAgentId,
      agentName: issued.agentName,
      verificationLevel: issued.verificationLevel,
      expiresAt: issued.expiresAt,
    });

    return issued;
  }

  list(
    organizationId: string,
    opts: { status?: string; search?: string; agentId?: string; page: number; pageSize: number },
  ) {
    this.sweepExpiredCredentials();
    const clauses: string[] = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (opts.status && opts.status !== 'all') {
      clauses.push('status = ?');
      params.push(opts.status);
    }
    if (opts.agentId) {
      clauses.push('agent_id = ?');
      params.push(opts.agentId);
    }
    if (opts.search?.trim()) {
      const like = `%${opts.search.trim().toLowerCase()}%`;
      clauses.push('(LOWER(id) LIKE ? OR LOWER(agent_name) LIKE ? OR LOWER(kya_agent_id) LIKE ?)');
      params.push(like, like, like);
    }

    const where = clauses.join(' AND ');
    const countRow = this.db.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM credentials WHERE ${where}`)
      .get(...params) as { cnt: number };

    const offset = (opts.page - 1) * opts.pageSize;
    const rows = this.db.conn
      .prepare(
        `SELECT * FROM credentials WHERE ${where}
         ORDER BY issued_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, opts.pageSize, offset) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapCredentialRow),
      total: countRow.cnt,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }

  getById(credentialId: string, organizationId: string) {
    this.sweepExpiredCredentials();
    const row = this.db.conn
      .prepare('SELECT * FROM credentials WHERE id = ? AND organization_id = ?')
      .get(credentialId, organizationId) as Record<string, unknown> | undefined;
    if (!row) throw notFound('Credential not found.');
    return mapCredentialRow(row);
  }

  getPublicCredentialById(credentialId: string) {
    this.sweepExpiredCredentials();
    const row = this.db.conn
      .prepare('SELECT * FROM credentials WHERE id = ?')
      .get(credentialId) as Record<string, unknown> | undefined;

    if (!row) {
      return {
        found: false as const,
        verification: this.buildUnknownResult(credentialId, 'Credential ID not found in registry.'),
      };
    }

    const verification = this.evaluateSixPointVerification(row);
    return {
      found: true as const,
      credential: {
        id: String(row.id),
        kyaAgentId: String(row.kya_agent_id),
        agentName: String(row.agent_name),
        agentVersion: String(row.agent_version),
        credentialVersion: Number(row.credential_version),
        issuer: String(row.issuer),
        ownerLabel: String(row.owner_label),
        verificationLevel: String(row.verification_level),
        riskClassification: String(row.risk_classification),
        riskScore: Number(row.risk_score),
        riskPolicyVersion: String(row.risk_policy_version),
        status: verification.effectiveStatus,
        issuedAt: String(row.issued_at),
        expiresAt: String(row.expires_at),
        revokedAt: row.revoked_at ? String(row.revoked_at) : null,
        revocationReason: row.revocation_reason ? String(row.revocation_reason) : null,
        algorithm: String(row.algorithm),
        kid: String(row.kid),
        canonicalHash: String(row.canonical_hash),
        jwsToken: String(row.jws_token),
      },
      verification,
    };
  }

  verifyCredential(input: {
    credentialId: string;
    expectedAgentId?: string;
    expectedVersion?: number;
    jwsToken?: string;
  }): VerificationResultDto {
    this.sweepExpiredCredentials();
    const row = this.db.conn
      .prepare('SELECT * FROM credentials WHERE id = ?')
      .get(input.credentialId) as Record<string, unknown> | undefined;

    if (!row) {
      return this.buildUnknownResult(
        input.credentialId,
        'Credential record does not exist in the authoritative registry.',
      );
    }

    return this.evaluateSixPointVerification(row, {
      expectedAgentId: input.expectedAgentId,
      expectedVersion: input.expectedVersion,
      overrideJws: input.jwsToken,
    });
  }

  verifyExternalToken(jwsToken: string): VerificationResultDto {
    this.sweepExpiredCredentials();
    const sigCheck = verifyEd25519Jws(jwsToken, (kid) => this.keys.getPublicKeyPemByKid(kid));
    const jti = typeof sigCheck.payload?.jti === 'string' ? sigCheck.payload.jti : null;

    if (!jti) {
      return this.buildUnknownResult(
        null,
        sigCheck.reason ?? 'Submitted JWS token is missing a valid credential identifier (jti).',
      );
    }

    const row = this.db.conn
      .prepare('SELECT * FROM credentials WHERE id = ?')
      .get(jti) as Record<string, unknown> | undefined;

    if (!row) {
      return this.buildUnknownResult(
        jti,
        'Credential referenced by JWS token is not present in the registry.',
      );
    }

    return this.evaluateSixPointVerification(row, {
      overrideJws: jwsToken,
      expectedAgentId: typeof sigCheck.payload?.sub === 'string' ? sigCheck.payload.sub : undefined,
      expectedVersion:
        typeof sigCheck.payload?.credentialVersion === 'number'
          ? sigCheck.payload.credentialVersion
          : undefined,
    });
  }

  revokeCredential(input: {
    organizationId: string;
    credentialId: string;
    actorId: string;
    actorName: string;
    reason: string;
    correlationId?: string;
  }) {
    if (input.reason.trim().length < 5) {
      throw badRequest('A revocation reason of at least 5 characters is required.');
    }

    const revoked = this.db.transaction(() => {
      const row = this.db.conn
        .prepare('SELECT * FROM credentials WHERE id = ? AND organization_id = ?')
        .get(input.credentialId, input.organizationId) as Record<string, unknown> | undefined;
      if (!row) throw notFound('Credential not found.');

      if (String(row.status) === 'revoked') {
        throw unprocessable('Credential is already revoked (terminal state).');
      }

      const now = new Date().toISOString();
      this.db.conn
        .prepare(
          `UPDATE credentials
           SET status = 'revoked', revoked_at = ?, revocation_reason = ?,
               revoked_by_user_id = ?, updated_at = ?
           WHERE id = ? AND organization_id = ?`,
        )
        .run(now, input.reason.trim(), input.actorId, now, input.credentialId, input.organizationId);

      this.audit.append({
        organizationId: input.organizationId,
        agentId: String(row.agent_id),
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'credential.revoked',
        previousState: String(row.status),
        newState: `revoked (${input.reason.trim()})`,
        evidenceRef: `credential://${input.credentialId}`,
        correlationId: input.correlationId,
      });

      return this.getById(input.credentialId, input.organizationId);
    });

    void this.developers.dispatchEvent(input.organizationId, 'credential.revoked', {
      credentialId: revoked.id,
      kyaAgentId: revoked.kyaAgentId,
      reason: revoked.revocationReason,
      revokedAt: revoked.revokedAt,
    });

    return revoked;
  }

  sweepExpiredCredentials(): number {
    const now = new Date().toISOString();
    const res = this.db.conn
      .prepare(
        `UPDATE credentials
         SET status = 'expired', updated_at = ?
         WHERE status = 'active' AND expires_at <= ?`,
      )
      .run(now, now);
    return Number(res.changes ?? 0);
  }

  private evaluateSixPointVerification(
    row: Record<string, unknown>,
    opts: { expectedAgentId?: string; expectedVersion?: number; overrideJws?: string } = {},
  ): VerificationResultDto {
    const failureReasons: string[] = [];
    const jwsToCheck = opts.overrideJws ?? String(row.jws_token);
    const sigCheck = verifyEd25519Jws(jwsToCheck, (kid) => this.keys.getPublicKeyPemByKid(kid));

    const payloadIssuer = typeof sigCheck.payload?.iss === 'string' ? sigCheck.payload.iss : null;
    const issuerAuthenticity =
      Boolean(sigCheck.header?.kid && this.keys.getPublicKeyPemByKid(sigCheck.header.kid)) &&
      payloadIssuer === String(row.issuer) &&
      String(row.issuer) === this.config.issuerId;
    if (!issuerAuthenticity) {
      failureReasons.push('Issuer authenticity check failed (unknown key or mismatched issuer).');
    }

    const signatureIntegrity =
      sigCheck.valid && sigCheck.canonicalHash === String(row.canonical_hash);
    if (!signatureIntegrity) {
      failureReasons.push(
        sigCheck.reason ?? 'JWS signature or canonical payload digest does not match.',
      );
    }

    const expiresAtMs = new Date(String(row.expires_at)).getTime();
    const notExpired = expiresAtMs > Date.now() && String(row.status) !== 'expired';
    if (!notExpired) {
      failureReasons.push(`Credential expired at ${String(row.expires_at)}.`);
    }

    const notRevoked = String(row.status) !== 'revoked' && String(row.status) !== 'suspended';
    if (!notRevoked) {
      failureReasons.push(
        `Credential is ${String(row.status)}${row.revocation_reason ? `: ${String(row.revocation_reason)}` : '.'}`,
      );
    }

    const tokenSub = typeof sigCheck.payload?.sub === 'string' ? sigCheck.payload.sub : null;
    const agentIdentifierMatches =
      tokenSub === String(row.kya_agent_id) &&
      (!opts.expectedAgentId || opts.expectedAgentId === String(row.kya_agent_id));
    if (!agentIdentifierMatches) {
      failureReasons.push('Agent identifier (sub) does not match credential record.');
    }

    const tokenVer =
      typeof sigCheck.payload?.credentialVersion === 'number'
        ? sigCheck.payload.credentialVersion
        : null;
    const credentialVersionMatches =
      tokenVer === Number(row.credential_version) &&
      (opts.expectedVersion === undefined || opts.expectedVersion === Number(row.credential_version));
    if (!credentialVersionMatches) {
      failureReasons.push('Credential version claim does not match registry record.');
    }

    const checks: VerificationChecks = {
      issuerAuthenticity,
      signatureIntegrity,
      notExpired,
      notRevoked,
      agentIdentifierMatches,
      credentialVersionMatches,
    };

    const trusted = Object.values(checks).every(Boolean);
    const effectiveStatus = !notRevoked
      ? String(row.status)
      : !notExpired
        ? 'expired'
        : String(row.status);

    return {
      credentialId: String(row.id),
      kyaAgentId: String(row.kya_agent_id),
      agentName: String(row.agent_name),
      agentVersion: String(row.agent_version),
      credentialVersion: Number(row.credential_version),
      issuer: String(row.issuer),
      algorithm: String(row.algorithm),
      kid: String(row.kid),
      effectiveStatus,
      trusted,
      checks,
      failureReasons,
      checkedAt: new Date().toISOString(),
      scopeNotice: SCOPE_NOTICE,
    };
  }

  private buildUnknownResult(credentialId: string | null, reason: string): VerificationResultDto {
    return {
      credentialId,
      kyaAgentId: null,
      agentName: null,
      agentVersion: null,
      credentialVersion: null,
      issuer: null,
      algorithm: null,
      kid: null,
      effectiveStatus: 'not_found',
      trusted: false,
      checks: {
        issuerAuthenticity: false,
        signatureIntegrity: false,
        notExpired: false,
        notRevoked: false,
        agentIdentifierMatches: false,
        credentialVersionMatches: false,
      },
      failureReasons: [reason],
      checkedAt: new Date().toISOString(),
      scopeNotice: SCOPE_NOTICE,
    };
  }
}

function mapCredentialRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    agentId: String(r.agent_id),
    kyaAgentId: String(r.kya_agent_id),
    agentName: String(r.agent_name),
    agentVersion: String(r.agent_version),
    credentialVersion: Number(r.credential_version),
    issuer: String(r.issuer),
    ownerLabel: String(r.owner_label),
    verificationLevel: String(r.verification_level) as 'standard' | 'restricted' | 'enhanced',
    riskClassification: String(r.risk_classification) as 'low' | 'moderate' | 'high' | 'critical',
    riskScore: Number(r.risk_score),
    riskPolicyVersion: String(r.risk_policy_version),
    status: String(r.status) as 'active' | 'suspended' | 'expired' | 'revoked',
    issuedAt: String(r.issued_at),
    expiresAt: String(r.expires_at),
    revokedAt: r.revoked_at ? String(r.revoked_at) : null,
    revocationReason: r.revocation_reason ? String(r.revocation_reason) : null,
    kid: String(r.kid),
    algorithm: String(r.algorithm),
    canonicalHash: String(r.canonical_hash),
    jwsToken: String(r.jws_token),
    payload: JSON.parse(String(r.payload_json)) as Record<string, unknown>,
  };
}
