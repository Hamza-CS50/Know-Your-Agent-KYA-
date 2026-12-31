import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../../config.ts';
import type { KyaDatabase } from '../../db/database.ts';
import { generateId, sha256Hex } from '../../core/crypto.ts';
import { badRequest, notFound } from '../../core/errors.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { AssessmentService } from '../assessments/assessmentService.ts';

const MAX_EVIDENCE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_EXT: Record<string, string> = {
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'application/json': '.json',
  'image/png': '.png',
  'image/jpeg': '.jpg',
};

function sanitizeOriginalFilename(raw: string): string {
  const base = path.basename(raw).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'evidence.bin';
}

function normalizeDomain(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0] ?? '';
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(cleaned)) {
    throw badRequest('Enter a valid domain name (e.g. agent.example.com).');
  }
  return cleaned;
}

export class OwnershipService {
  private readonly db: KyaDatabase;
  private readonly config: AppConfig;
  private readonly audit: AuditService;
  private readonly assessments: AssessmentService;

  constructor(
    db: KyaDatabase,
    config: AppConfig,
    audit: AuditService,
    assessments: AssessmentService,
  ) {
    this.db = db;
    this.config = config;
    this.audit = audit;
    this.assessments = assessments;
  }

  private ensureUploadDir(): string {
    const resolved = path.resolve(this.config.uploadDir);
    if (!fs.existsSync(resolved)) {
      fs.mkdirSync(resolved, { recursive: true });
    }
    return resolved;
  }

  listChallenges(agentId: string, organizationId: string) {
    const rows = this.db.conn
      .prepare(
        `SELECT * FROM ownership_challenges
         WHERE agent_id = ? AND organization_id = ?
         ORDER BY created_at DESC`,
      )
      .all(agentId, organizationId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      agentId: String(r.agent_id),
      domain: String(r.domain),
      method: String(r.method),
      txtHost: String(r.txt_host),
      txtToken: String(r.txt_token),
      status: String(r.status) as 'pending' | 'verified' | 'failed',
      lastCheckedAt: r.last_checked_at ? String(r.last_checked_at) : null,
      lastError: r.last_error ? String(r.last_error) : null,
      verifiedAt: r.verified_at ? String(r.verified_at) : null,
      createdAt: String(r.created_at),
    }));
  }

  createChallenge(input: {
    organizationId: string;
    agentId: string;
    domain: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    const agent = this.db.conn
      .prepare('SELECT id, domain FROM agents WHERE id = ? AND organization_id = ?')
      .get(input.agentId, input.organizationId) as { id: string; domain: string } | undefined;
    if (!agent) throw notFound('Agent not found.');

    const normalizedDomain = normalizeDomain(input.domain);
    const id = generateId('own');
    const txtHost = `_kya-verify.${normalizedDomain}`;
    const txtToken = `kya-verify=${crypto.randomBytes(16).toString('hex')}`;
    const now = new Date().toISOString();

    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `INSERT INTO ownership_challenges (
             id, organization_id, agent_id, domain, method, txt_host, txt_token,
             status, created_at
           ) VALUES (?, ?, ?, ?, 'dns', ?, ?, 'pending', ?)`,
        )
        .run(id, input.organizationId, input.agentId, normalizedDomain, txtHost, txtToken, now);

      this.db.conn
        .prepare('UPDATE agents SET domain = ?, ownership_method = ?, updated_at = ? WHERE id = ?')
        .run(normalizedDomain, 'dns', now, input.agentId);

      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'ownership.challenge_created',
        previousState: agent.domain || 'unset',
        newState: `TXT ${txtHost}`,
        evidenceRef: `ownership://${id}`,
        correlationId: input.correlationId,
      });
    });

    return {
      id,
      agentId: input.agentId,
      domain: normalizedDomain,
      method: 'dns',
      txtHost,
      txtToken,
      status: 'pending' as const,
      lastCheckedAt: null,
      lastError: null,
      verifiedAt: null,
      createdAt: now,
    };
  }

  async verifyDnsChallenge(input: {
    organizationId: string;
    challengeId: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    const row = this.db.conn
      .prepare(
        `SELECT * FROM ownership_challenges
         WHERE id = ? AND organization_id = ?`,
      )
      .get(input.challengeId, input.organizationId) as Record<string, unknown> | undefined;
    if (!row) throw notFound('Ownership challenge not found.');

    const txtHost = String(row.txt_host);
    const expectedToken = String(row.txt_token);
    const now = new Date().toISOString();

    let foundValues: string[] = [];
    let dnsError: string | null = null;
    try {
      const records = await dns.resolveTxt(txtHost);
      foundValues = records.map((parts) => parts.join(''));
    } catch (err) {
      dnsError = err instanceof Error ? err.message : 'DNS TXT lookup failed.';
    }

    const matched = foundValues.some((val) => val.trim() === expectedToken);

    if (matched) {
      this.db.transaction(() => {
        this.db.conn
          .prepare(
            `UPDATE ownership_challenges
             SET status = 'verified', last_checked_at = ?, last_error = NULL,
                 verified_by_user_id = ?, verified_at = ?
             WHERE id = ?`,
          )
          .run(now, input.actorId, now, input.challengeId);

        this.db.conn
          .prepare(
            `UPDATE agents
             SET domain = ?, domain_verified = 1, identity_verified = 1,
                 ownership_method = 'dns', updated_at = ?
             WHERE id = ? AND organization_id = ?`,
          )
          .run(String(row.domain), now, String(row.agent_id), input.organizationId);

        this.audit.append({
          organizationId: input.organizationId,
          agentId: String(row.agent_id),
          actorId: input.actorId,
          actorName: input.actorName,
          eventType: 'ownership.dns_verified',
          previousState: 'pending',
          newState: `verified (${txtHost})`,
          evidenceRef: `dns://${txtHost}`,
          correlationId: input.correlationId,
        });

        this.assessments.runAssessment({
          organizationId: input.organizationId,
          agentId: String(row.agent_id),
          actorId: input.actorId,
          actorName: input.actorName,
          reason: 'DNS TXT ownership verified',
          correlationId: input.correlationId,
        });
      });

      return {
        id: input.challengeId,
        status: 'verified' as const,
        txtHost,
        checkedAt: now,
        matched: true,
        message: `Verified matching DNS TXT token on ${txtHost}.`,
      };
    }

    const errorMessage = dnsError
      ? `DNS lookup for ${txtHost} did not find the verification token (${dnsError}).`
      : `TXT records found on ${txtHost}, but none matched the expected token.`;

    this.db.conn
      .prepare(
        `UPDATE ownership_challenges
         SET status = 'failed', last_checked_at = ?, last_error = ?
         WHERE id = ?`,
      )
      .run(now, errorMessage, input.challengeId);

    this.audit.append({
      organizationId: input.organizationId,
      agentId: String(row.agent_id),
      actorId: input.actorId,
      actorName: input.actorName,
      eventType: 'ownership.dns_check_failed',
      previousState: String(row.status),
      newState: `failed (${txtHost})`,
      evidenceRef: `dns://${txtHost}`,
      correlationId: input.correlationId,
    });

    return {
      id: input.challengeId,
      status: 'failed' as const,
      txtHost,
      checkedAt: now,
      matched: false,
      message: errorMessage,
    };
  }

  approveManualOwnership(input: {
    organizationId: string;
    agentId: string;
    actorId: string;
    actorName: string;
    method: 'document' | 'admin_approval' | 'third_party';
    notes: string;
    correlationId?: string;
  }) {
    if (input.notes.trim().length < 10) {
      throw badRequest('Manual ownership approval requires documented verification notes (10+ chars).');
    }

    return this.db.transaction(() => {
      const agent = this.db.conn
        .prepare('SELECT id, domain, identity_verified FROM agents WHERE id = ? AND organization_id = ?')
        .get(input.agentId, input.organizationId) as
        | { id: string; domain: string; identity_verified: number }
        | undefined;
      if (!agent) throw notFound('Agent not found.');

      const now = new Date().toISOString();
      const id = generateId('own');

      this.db.conn
        .prepare(
          `INSERT INTO ownership_challenges (
             id, organization_id, agent_id, domain, method, txt_host, txt_token,
             status, last_checked_at, verified_by_user_id, verified_at, created_at
           ) VALUES (?, ?, ?, ?, ?, 'manual-review', ?, 'verified', ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          input.agentId,
          agent.domain || 'manual',
          input.method,
          input.notes.trim().slice(0, 200),
          now,
          input.actorId,
          now,
          now,
        );

      this.db.conn
        .prepare(
          `UPDATE agents
           SET identity_verified = 1, ownership_method = ?, updated_at = ?
           WHERE id = ? AND organization_id = ?`,
        )
        .run(input.method, now, input.agentId, input.organizationId);

      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'ownership.manual_approved',
        previousState: agent.identity_verified ? 'verified' : 'unverified',
        newState: `identity_verified via ${input.method} (${input.notes.trim().slice(0, 80)})`,
        evidenceRef: `ownership://${id}`,
        correlationId: input.correlationId,
      });

      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Manual ownership approval (${input.method})`,
        correlationId: input.correlationId,
      });

      return { id, status: 'verified' as const, method: input.method, verifiedAt: now };
    });
  }

  uploadEvidence(input: {
    organizationId: string;
    agentId: string;
    actorId: string;
    actorName: string;
    filename: string;
    mimeType: string;
    base64Content: string;
    correlationId?: string;
  }) {
    const agent = this.db.conn
      .prepare('SELECT id FROM agents WHERE id = ? AND organization_id = ?')
      .get(input.agentId, input.organizationId);
    if (!agent) throw notFound('Agent not found.');

    const ext = ALLOWED_MIME_EXT[input.mimeType];
    if (!ext) {
      throw badRequest(
        `Unsupported evidence file type "${input.mimeType}". Allowed: PDF, TXT, JSON, PNG, JPEG.`,
      );
    }

    const stripped = input.base64Content.includes(',')
      ? input.base64Content.split(',')[1] ?? ''
      : input.base64Content;

    const buffer = Buffer.from(stripped, 'base64');
    if (buffer.length === 0) {
      throw badRequest('Evidence file content is empty.');
    }
    if (buffer.length > MAX_EVIDENCE_BYTES) {
      throw badRequest('Evidence file exceeds the 2 MB maximum upload size.');
    }

    const originalFilename = sanitizeOriginalFilename(input.filename);
    const id = generateId('evd');
    const storageFilename = `${crypto.randomUUID()}${ext}`;
    const uploadRoot = this.ensureUploadDir();
    const targetPath = path.resolve(uploadRoot, storageFilename);

    // Strict directory confinement check
    if (!targetPath.startsWith(uploadRoot + path.sep)) {
      throw badRequest('Invalid storage path.');
    }

    fs.writeFileSync(targetPath, buffer);
    const checksum = sha256Hex(buffer);
    const now = new Date().toISOString();

    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `INSERT INTO evidence_objects (
             id, organization_id, agent_id, original_filename, storage_filename,
             mime_type, byte_size, sha256_hash, uploaded_by_user_id, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          input.agentId,
          originalFilename,
          storageFilename,
          input.mimeType,
          buffer.length,
          checksum,
          input.actorId,
          now,
        );

      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'evidence.uploaded',
        previousState: 'none',
        newState: `${originalFilename} (${buffer.length}B, sha256=${checksum.slice(0, 16)}...)`,
        evidenceRef: `evidence://${id}`,
        correlationId: input.correlationId,
      });
    });

    return {
      id,
      agentId: input.agentId,
      originalFilename,
      mimeType: input.mimeType,
      byteSize: buffer.length,
      sha256Hash: checksum,
      createdAt: now,
    };
  }

  listEvidence(agentId: string, organizationId: string) {
    const rows = this.db.conn
      .prepare(
        `SELECT id, agent_id, original_filename, mime_type, byte_size, sha256_hash, created_at
         FROM evidence_objects
         WHERE agent_id = ? AND organization_id = ?
         ORDER BY created_at DESC`,
      )
      .all(agentId, organizationId) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      agentId: String(r.agent_id),
      originalFilename: String(r.original_filename),
      mimeType: String(r.mime_type),
      byteSize: Number(r.byte_size),
      sha256Hash: String(r.sha256_hash),
      createdAt: String(r.created_at),
    }));
  }

  getEvidenceFile(evidenceId: string, organizationId: string) {
    const row = this.db.conn
      .prepare(
        `SELECT original_filename, storage_filename, mime_type, byte_size, sha256_hash
         FROM evidence_objects
         WHERE id = ? AND organization_id = ?`,
      )
      .get(evidenceId, organizationId) as
      | {
          original_filename: string;
          storage_filename: string;
          mime_type: string;
          byte_size: number;
          sha256_hash: string;
        }
      | undefined;

    if (!row) throw notFound('Evidence file not found.');
    const uploadRoot = this.ensureUploadDir();
    const targetPath = path.resolve(uploadRoot, path.basename(row.storage_filename));
    if (!targetPath.startsWith(uploadRoot + path.sep) || !fs.existsSync(targetPath)) {
      throw notFound('Evidence file object is missing from storage.');
    }

    return {
      filename: row.original_filename,
      mimeType: row.mime_type,
      byteSize: row.byte_size,
      sha256Hash: row.sha256_hash,
      buffer: fs.readFileSync(targetPath),
    };
  }
}
