import type { KyaDatabase } from '../../db/database.ts';
import { buildAuditEventHash, generateId } from '../../core/crypto.ts';

export const GENESIS_PREV_HASH = 'GENESIS_00000000000000000000000000000000';

export interface AppendAuditInput {
  organizationId: string;
  agentId?: string | null;
  actorId?: string | null;
  actorName: string;
  eventType: string;
  previousState: string;
  newState: string;
  evidenceRef?: string | null;
  correlationId?: string;
}

export interface AuditEventDto {
  id: string;
  organizationId: string;
  seq: number;
  agentId: string | null;
  agentName: string | null;
  actorId: string | null;
  actorName: string;
  eventType: string;
  previousState: string;
  newState: string;
  evidenceRef: string | null;
  correlationId: string;
  prevHash: string;
  recordHash: string;
  createdAt: string;
}

export class AuditService {
  private readonly db: KyaDatabase;

  constructor(db: KyaDatabase) {
    this.db = db;
  }

  append(input: AppendAuditInput): AuditEventDto {
    return this.db.transaction(() => {
      const latest = this.db.conn
        .prepare(
          `SELECT seq, record_hash
           FROM audit_events
           WHERE organization_id = ?
           ORDER BY seq DESC
           LIMIT 1`,
        )
        .get(input.organizationId) as { seq: number; record_hash: string } | undefined;

      const seq = latest ? latest.seq + 1 : 1;
      const prevHash = latest ? latest.record_hash : GENESIS_PREV_HASH;
      const id = generateId('aud');
      const correlationId = input.correlationId ?? generateId('req');
      const createdAt = new Date().toISOString();
      const agentId = input.agentId ?? null;
      const actorId = input.actorId ?? null;
      const evidenceRef = input.evidenceRef ?? null;

      const recordHash = buildAuditEventHash({
        seq,
        organizationId: input.organizationId,
        id,
        agentId,
        actorId,
        actorName: input.actorName,
        eventType: input.eventType,
        previousState: input.previousState,
        newState: input.newState,
        evidenceRef,
        correlationId,
        prevHash,
        createdAt,
      });

      this.db.conn
        .prepare(
          `INSERT INTO audit_events (
             id, organization_id, seq, agent_id, actor_id, actor_name,
             event_type, previous_state, new_state, evidence_ref,
             correlation_id, prev_hash, record_hash, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          id,
          input.organizationId,
          seq,
          agentId,
          actorId,
          input.actorName,
          input.eventType,
          input.previousState,
          input.newState,
          evidenceRef,
          correlationId,
          prevHash,
          recordHash,
          createdAt,
        );

      return {
        id,
        organizationId: input.organizationId,
        seq,
        agentId,
        agentName: null,
        actorId,
        actorName: input.actorName,
        eventType: input.eventType,
        previousState: input.previousState,
        newState: input.newState,
        evidenceRef,
        correlationId,
        prevHash,
        recordHash,
        createdAt,
      };
    });
  }

  list(
    organizationId: string,
    opts: { search?: string; agentId?: string; page: number; pageSize: number },
  ): { items: AuditEventDto[]; total: number; page: number; pageSize: number } {
    const conditions: string[] = ['e.organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (opts.agentId) {
      conditions.push('e.agent_id = ?');
      params.push(opts.agentId);
    }
    if (opts.search?.trim()) {
      const like = `%${opts.search.trim().toLowerCase()}%`;
      conditions.push(
        '(LOWER(e.event_type) LIKE ? OR LOWER(e.actor_name) LIKE ? OR LOWER(e.new_state) LIKE ? OR LOWER(e.correlation_id) LIKE ? OR LOWER(COALESCE(a.name, \'\')) LIKE ?)',
      );
      params.push(like, like, like, like, like);
    }

    const whereClause = conditions.join(' AND ');
    const countRow = this.db.conn
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM audit_events e
         LEFT JOIN agents a ON a.id = e.agent_id
         WHERE ${whereClause}`,
      )
      .get(...params) as { cnt: number };

    const offset = (opts.page - 1) * opts.pageSize;
    const rows = this.db.conn
      .prepare(
        `SELECT e.*, a.name AS agent_name
         FROM audit_events e
         LEFT JOIN agents a ON a.id = e.agent_id
         WHERE ${whereClause}
         ORDER BY e.seq DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, opts.pageSize, offset) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapAuditRow),
      total: countRow.cnt,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }

  verifyChain(organizationId: string): {
    valid: boolean;
    checkedCount: number;
    brokenAtSeq: number | null;
    reason?: string;
    headHash: string | null;
  } {
    const rows = this.db.conn
      .prepare(
        `SELECT * FROM audit_events
         WHERE organization_id = ?
         ORDER BY seq ASC`,
      )
      .all(organizationId) as Array<Record<string, unknown>>;

    if (rows.length === 0) {
      return { valid: true, checkedCount: 0, brokenAtSeq: null, headHash: null };
    }

    let expectedPrev = GENESIS_PREV_HASH;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const expectedSeq = i + 1;
      const seq = Number(r.seq);
      if (seq !== expectedSeq) {
        return {
          valid: false,
          checkedCount: i + 1,
          brokenAtSeq: seq,
          reason: `Sequence gap detected: expected seq ${expectedSeq}, found ${seq}.`,
          headHash: null,
        };
      }
      if (r.prev_hash !== expectedPrev) {
        return {
          valid: false,
          checkedCount: i + 1,
          brokenAtSeq: seq,
          reason: `Broken prevHash chain link at seq ${seq} (${r.id}).`,
          headHash: null,
        };
      }
      const recomputed = buildAuditEventHash({
        seq,
        organizationId: String(r.organization_id),
        id: String(r.id),
        agentId: r.agent_id ? String(r.agent_id) : null,
        actorId: r.actor_id ? String(r.actor_id) : null,
        actorName: String(r.actor_name),
        eventType: String(r.event_type),
        previousState: String(r.previous_state),
        newState: String(r.new_state),
        evidenceRef: r.evidence_ref ? String(r.evidence_ref) : null,
        correlationId: String(r.correlation_id),
        prevHash: String(r.prev_hash),
        createdAt: String(r.created_at),
      });
      if (r.record_hash !== recomputed) {
        return {
          valid: false,
          checkedCount: i + 1,
          brokenAtSeq: seq,
          reason: `SHA-256 recordHash mismatch at seq ${seq} (${r.id}).`,
          headHash: null,
        };
      }
      expectedPrev = String(r.record_hash);
    }

    return {
      valid: true,
      checkedCount: rows.length,
      brokenAtSeq: null,
      headHash: expectedPrev,
    };
  }
}

function mapAuditRow(r: Record<string, unknown>): AuditEventDto {
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    seq: Number(r.seq),
    agentId: r.agent_id ? String(r.agent_id) : null,
    agentName: r.agent_name ? String(r.agent_name) : null,
    actorId: r.actor_id ? String(r.actor_id) : null,
    actorName: String(r.actor_name),
    eventType: String(r.event_type),
    previousState: String(r.previous_state),
    newState: String(r.new_state),
    evidenceRef: r.evidence_ref ? String(r.evidence_ref) : null,
    correlationId: String(r.correlation_id),
    prevHash: String(r.prev_hash),
    recordHash: String(r.record_hash),
    createdAt: String(r.created_at),
  };
}
