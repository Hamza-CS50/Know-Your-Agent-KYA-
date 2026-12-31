import type { KyaDatabase } from '../../db/database.ts';
import { badRequest, notFound } from '../../core/errors.ts';
import type { Role } from '../../core/validation.ts';
import type { AuditService } from '../audit/auditService.ts';

export interface OrganizationDto {
  id: string;
  name: string;
  domain: string;
  website: string;
  domainVerified: boolean;
  plan: string;
  autoApproveMaxRisk: number;
  manualReviewThreshold: number;
  requireDomainVerificationForProd: boolean;
  defaultCredentialTtlDays: number;
  members: Array<{
    id: string;
    email: string;
    displayName: string;
    role: Role;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export class OrgService {
  private readonly db: KyaDatabase;
  private readonly audit: AuditService;

  constructor(db: KyaDatabase, audit: AuditService) {
    this.db = db;
    this.audit = audit;
  }

  getOrganization(organizationId: string): OrganizationDto {
    const org = this.db.conn
      .prepare('SELECT * FROM organizations WHERE id = ?')
      .get(organizationId) as Record<string, unknown> | undefined;
    if (!org) throw notFound('Organization not found.');

    const members = this.db.conn
      .prepare(
        `SELECT u.id, u.email, u.display_name, m.role, m.created_at
         FROM organization_members m
         JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = ?
         ORDER BY m.created_at ASC`,
      )
      .all(organizationId) as Array<{
      id: string;
      email: string;
      display_name: string;
      role: Role;
      created_at: string;
    }>;

    return {
      id: String(org.id),
      name: String(org.name),
      domain: String(org.domain),
      website: String(org.website),
      domainVerified: Boolean(org.domain_verified),
      plan: String(org.plan),
      autoApproveMaxRisk: Number(org.auto_approve_max_risk),
      manualReviewThreshold: Number(org.manual_review_threshold),
      requireDomainVerificationForProd: Boolean(org.require_domain_verification_for_prod),
      defaultCredentialTtlDays: Number(org.default_credential_ttl_days),
      members: members.map((m) => ({
        id: m.id,
        email: m.email,
        displayName: m.display_name,
        role: m.role,
        createdAt: m.created_at,
      })),
      createdAt: String(org.created_at),
      updatedAt: String(org.updated_at),
    };
  }

  updatePolicy(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    name?: string;
    domain?: string;
    website?: string;
    autoApproveMaxRisk?: number;
    manualReviewThreshold?: number;
    requireDomainVerificationForProd?: boolean;
    defaultCredentialTtlDays?: number;
    correlationId?: string;
  }): OrganizationDto {
    const current = this.getOrganization(input.organizationId);
    const nextAuto = input.autoApproveMaxRisk ?? current.autoApproveMaxRisk;
    const nextManual = input.manualReviewThreshold ?? current.manualReviewThreshold;
    if (nextAuto > nextManual) {
      throw badRequest(
        'Auto-approve max risk cannot exceed mandatory manual review threshold.',
      );
    }

    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `UPDATE organizations
           SET name = ?, domain = ?, website = ?,
               auto_approve_max_risk = ?, manual_review_threshold = ?,
               require_domain_verification_for_prod = ?, default_credential_ttl_days = ?,
               updated_at = ?
           WHERE id = ?`,
        )
        .run(
          (input.name ?? current.name).trim(),
          (input.domain ?? current.domain).trim().toLowerCase(),
          (input.website ?? current.website).trim(),
          nextAuto,
          nextManual,
          (input.requireDomainVerificationForProd ?? current.requireDomainVerificationForProd) ? 1 : 0,
          input.defaultCredentialTtlDays ?? current.defaultCredentialTtlDays,
          now,
          input.organizationId,
        );

      this.audit.append({
        organizationId: input.organizationId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'organization.policy_updated',
        previousState: `auto<=${current.autoApproveMaxRisk}, manual>=${current.manualReviewThreshold}`,
        newState: `auto<=${nextAuto}, manual>=${nextManual}, ttl=${input.defaultCredentialTtlDays ?? current.defaultCredentialTtlDays}d`,
        correlationId: input.correlationId,
      });
    });

    return this.getOrganization(input.organizationId);
  }

  getDashboardStats(
    organizationId: string,
    filters: { status?: string; risk?: string; environment?: string; framework?: string },
  ) {
    const clauses = ['organization_id = ?'];
    const params: string[] = [organizationId];
    if (filters.status && filters.status !== 'all') {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.risk && filters.risk !== 'all') {
      clauses.push('risk_classification = ?');
      params.push(filters.risk);
    }
    if (filters.environment && filters.environment !== 'all') {
      clauses.push('environment = ?');
      params.push(filters.environment);
    }
    if (filters.framework && filters.framework !== 'all') {
      clauses.push('framework = ?');
      params.push(filters.framework);
    }
    const where = clauses.join(' AND ');

    const counts = this.db.conn
      .prepare(
        `SELECT
           COUNT(*) AS total,
           SUM(CASE WHEN status IN ('verified','verified_with_restrictions') THEN 1 ELSE 0 END) AS verified,
           SUM(CASE WHEN status IN ('pending_verification','under_review') THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN risk_classification IN ('high','critical') THEN 1 ELSE 0 END) AS high_risk,
           SUM(CASE WHEN status = 'suspended' THEN 1 ELSE 0 END) AS suspended
         FROM agents WHERE ${where}`,
      )
      .get(...params) as Record<string, number | null>;

    const activeCreds = this.db.conn
      .prepare(
        `SELECT COUNT(*) AS cnt FROM credentials
         WHERE organization_id = ? AND status = 'active' AND expires_at > ?`,
      )
      .get(organizationId, new Date().toISOString()) as { cnt: number };

    const openAlerts = this.db.conn
      .prepare(
        'SELECT COUNT(*) AS cnt FROM monitoring_events WHERE organization_id = ? AND acknowledged = 0',
      )
      .get(organizationId) as { cnt: number };

    const riskBucketsRaw = this.db.conn
      .prepare(
        `SELECT risk_classification AS key, COUNT(*) AS count
         FROM agents WHERE ${where}
         GROUP BY risk_classification`,
      )
      .all(...params) as Array<{ key: string; count: number }>;

    const riskMap = new Map(riskBucketsRaw.map((r) => [r.key, r.count]));
    const riskDistribution = ['low', 'moderate', 'high', 'critical'].map((k) => ({
      key: k,
      name: k.charAt(0).toUpperCase() + k.slice(1),
      count: riskMap.get(k) ?? 0,
    }));

    // Real registration timeline computed strictly from persisted created_at dates
    const trendRows = this.db.conn
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
         FROM agents WHERE ${where}
         GROUP BY substr(created_at, 1, 10)
         ORDER BY day ASC`,
      )
      .all(...params) as Array<{ day: string; count: number }>;

    let cumulative = 0;
    const registrationTrend = trendRows.map((r) => {
      cumulative += r.count;
      return { date: r.day, added: r.count, total: cumulative };
    });

    const frameworks = (
      this.db.conn
        .prepare('SELECT DISTINCT framework FROM agents WHERE organization_id = ? ORDER BY framework ASC')
        .all(organizationId) as Array<{ framework: string }>
    ).map((r) => r.framework);

    const openFindings = this.db.conn
      .prepare(
        `SELECT f.id, f.finding_code, f.category, f.severity, f.title, f.evidence_ref,
                a.agent_id, ag.name AS agent_name
         FROM risk_findings f
         JOIN risk_assessments a ON a.id = f.assessment_id
         JOIN agents ag ON ag.id = a.agent_id
         WHERE a.organization_id = ?
           AND a.id IN (
             SELECT id FROM risk_assessments r2
             WHERE r2.agent_id = a.agent_id
             ORDER BY r2.created_at DESC
             LIMIT 1
           )
         ORDER BY CASE f.severity WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'moderate' THEN 2 ELSE 3 END,
                  f.created_at DESC
         LIMIT 6`,
      )
      .all(organizationId) as Array<Record<string, unknown>>;

    const recentAudit = this.db.conn
      .prepare(
        `SELECT e.id, e.seq, e.event_type, e.actor_name, e.agent_id, a.name AS agent_name,
                e.new_state, e.created_at
         FROM audit_events e
         LEFT JOIN agents a ON a.id = e.agent_id
         WHERE e.organization_id = ?
         ORDER BY e.seq DESC
         LIMIT 6`,
      )
      .all(organizationId) as Array<Record<string, unknown>>;

    return {
      kpis: {
        totalAgents: Number(counts.total ?? 0),
        verified: Number(counts.verified ?? 0),
        pendingReview: Number(counts.pending ?? 0),
        highOrCritical: Number(counts.high_risk ?? 0),
        suspended: Number(counts.suspended ?? 0),
        activeCredentials: activeCreds.cnt,
        openAlerts: openAlerts.cnt,
      },
      riskDistribution,
      registrationTrend,
      frameworks,
      openFindings: openFindings.map((f) => ({
        id: String(f.id),
        findingCode: String(f.finding_code),
        category: String(f.category),
        severity: String(f.severity),
        title: String(f.title),
        evidenceRef: String(f.evidence_ref),
        agentId: String(f.agent_id),
        agentName: String(f.agent_name),
      })),
      recentActivity: recentAudit.map((e) => ({
        id: String(e.id),
        seq: Number(e.seq),
        eventType: String(e.event_type),
        actorName: String(e.actor_name),
        agentId: e.agent_id ? String(e.agent_id) : null,
        agentName: e.agent_name ? String(e.agent_name) : null,
        newState: String(e.new_state),
        createdAt: String(e.created_at),
      })),
    };
  }

  getPublicStats() {
    const agents = this.db.conn.prepare('SELECT COUNT(*) AS cnt FROM agents').get() as { cnt: number };
    const creds = this.db.conn
      .prepare("SELECT COUNT(*) AS cnt FROM credentials WHERE status = 'active' AND expires_at > ?")
      .get(new Date().toISOString()) as { cnt: number };
    const audits = this.db.conn.prepare('SELECT COUNT(*) AS cnt FROM audit_events').get() as { cnt: number };
    return {
      registeredAgents: agents.cnt,
      activeCredentials: creds.cnt,
      auditEvents: audits.cnt,
    };
  }
}
