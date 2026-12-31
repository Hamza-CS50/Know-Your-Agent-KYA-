import type { KyaDatabase } from '../../db/database.ts';
import {
  canonicalizeJson,
  generateId,
  generateKyaAgentId,
  sha256Hex,
} from '../../core/crypto.ts';
import { notFound } from '../../core/errors.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { AssessmentService } from '../assessments/assessmentService.ts';

export interface AgentControls {
  mfaEnforced: boolean;
  rateLimited: boolean;
  sandboxedExecution: boolean;
  humanInTheLoop: boolean;
  runtimeTelemetryEnabled: boolean;
  signedDependencies: boolean;
  auditLoggingEnabled: boolean;
  promptInjectionGuard: boolean;
  rollbackSupported: boolean;
}

export interface AgentSummaryDto {
  id: string;
  kyaId: string;
  organizationId: string;
  developerName: string;
  developerEmail: string;
  domain: string;
  domainVerified: boolean;
  ownershipMethod: string;
  name: string;
  description: string;
  framework: string;
  modelProvider: string;
  modelIdentifier: string;
  environment: 'development' | 'staging' | 'production';
  version: string;
  status: string;
  identityVerified: boolean;
  configurationAssessed: boolean;
  behaviorMonitored: boolean;
  dataClassification: 'public' | 'internal' | 'confidential' | 'regulated';
  riskScore: number;
  riskClassification: 'low' | 'moderate' | 'high' | 'critical';
  controls: AgentControls;
  createdAt: string;
  updatedAt: string;
}

export class AgentService {
  private readonly db: KyaDatabase;
  private readonly audit: AuditService;
  private readonly assessments: AssessmentService;

  constructor(db: KyaDatabase, audit: AuditService, assessments: AssessmentService) {
    this.db = db;
    this.audit = audit;
    this.assessments = assessments;
  }

  create(input: {
    organizationId: string;
    actorId: string | null;
    actorName: string;
    developerName: string;
    developerEmail: string;
    domain?: string;
    ownershipMethod?: 'email' | 'dns' | 'document' | 'admin_approval' | 'third_party';
    name: string;
    description: string;
    framework: string;
    modelProvider: string;
    modelIdentifier: string;
    environment: 'development' | 'staging' | 'production';
    version: string;
    dataClassification: 'public' | 'internal' | 'confidential' | 'regulated';
    controls: AgentControls;
    capabilities?: Array<{
      name: string;
      category: string;
      description?: string;
      tools?: string[];
      requiredPermissions?: string[];
      dataAccess?: 'public' | 'internal' | 'confidential' | 'regulated';
      declaredRisk?: 'low' | 'moderate' | 'high' | 'critical';
      evidenceRef?: string;
    }>;
    permissions?: Array<{
      resource: string;
      category: string;
      scope: string;
      excessive?: boolean;
      leastPrivilegeRecommendation?: string;
    }>;
    correlationId?: string;
  }) {
    return this.db.transaction(() => {
      const id = generateId('agt');
      const kyaId = generateKyaAgentId();
      const now = new Date().toISOString();
      const domain = (input.domain ?? '').trim().toLowerCase();

      this.db.conn
        .prepare(
          `INSERT INTO agents (
             id, kya_id, organization_id, created_by_user_id,
             developer_name, developer_email, domain, domain_verified, ownership_method,
             name, description, framework, model_provider, model_identifier,
             environment, version, status,
             identity_verified, configuration_assessed, behavior_monitored,
             data_classification, risk_score, risk_classification, controls_json,
             created_at, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 0, 0, ?, ?, 0, 'low', ?, ?, ?)`,
        )
        .run(
          id,
          kyaId,
          input.organizationId,
          input.actorId,
          input.developerName.trim(),
          input.developerEmail.trim().toLowerCase(),
          domain,
          input.ownershipMethod ?? 'dns',
          input.name.trim(),
          input.description.trim(),
          input.framework.trim(),
          input.modelProvider.trim(),
          input.modelIdentifier.trim(),
          input.environment,
          input.version.trim(),
          input.controls.runtimeTelemetryEnabled ? 1 : 0,
          input.dataClassification,
          JSON.stringify(input.controls),
          now,
          now,
        );

      const insertCap = this.db.conn.prepare(
        `INSERT INTO agent_capabilities (
           id, agent_id, name, category, description, tools_json,
           required_permissions_json, data_access, declared_risk, evidence_ref, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const cap of input.capabilities ?? []) {
        insertCap.run(
          generateId('cap'),
          id,
          cap.name.trim(),
          cap.category,
          (cap.description ?? '').trim(),
          JSON.stringify(cap.tools ?? []),
          JSON.stringify(cap.requiredPermissions ?? []),
          cap.dataAccess ?? input.dataClassification,
          cap.declaredRisk ?? 'low',
          cap.evidenceRef ?? null,
          now,
        );
      }

      const insertPerm = this.db.conn.prepare(
        `INSERT INTO agent_permissions (
           id, agent_id, resource, category, scope, excessive,
           least_privilege_recommendation, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      for (const perm of input.permissions ?? []) {
        insertPerm.run(
          generateId('prm'),
          id,
          perm.resource.trim(),
          perm.category,
          perm.scope.trim(),
          perm.excessive ? 1 : 0,
          perm.leastPrivilegeRecommendation ?? null,
          now,
        );
      }

      this.recordVersionSnapshot(
        id,
        input.organizationId,
        input.actorId,
        `Initial registration v${input.version.trim()}`,
      );

      this.audit.append({
        organizationId: input.organizationId,
        agentId: id,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'agent.registered',
        previousState: 'none',
        newState: `${input.name.trim()} (${kyaId}, v${input.version.trim()}, env=${input.environment})`,
        evidenceRef: `agent://${id}/versions/${input.version.trim()}`,
        correlationId: input.correlationId,
      });

      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: id,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: 'Initial registration assessment',
        correlationId: input.correlationId,
      });

      return this.getById(id, input.organizationId);
    });
  }

  list(
    organizationId: string,
    opts: {
      search?: string;
      status?: string;
      risk?: string;
      environment?: string;
      framework?: string;
      sortBy?: string;
      sortDir?: 'asc' | 'desc';
      page: number;
      pageSize: number;
    },
  ): { items: AgentSummaryDto[]; total: number; page: number; pageSize: number } {
    const clauses: string[] = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (opts.status && opts.status !== 'all') {
      clauses.push('status = ?');
      params.push(opts.status);
    }
    if (opts.risk && opts.risk !== 'all') {
      clauses.push('risk_classification = ?');
      params.push(opts.risk);
    }
    if (opts.environment && opts.environment !== 'all') {
      clauses.push('environment = ?');
      params.push(opts.environment);
    }
    if (opts.framework && opts.framework !== 'all') {
      clauses.push('framework = ?');
      params.push(opts.framework);
    }
    if (opts.search?.trim()) {
      const like = `%${opts.search.trim().toLowerCase()}%`;
      clauses.push(
        '(LOWER(name) LIKE ? OR LOWER(kya_id) LIKE ? OR LOWER(developer_name) LIKE ? OR LOWER(framework) LIKE ? OR LOWER(domain) LIKE ?)',
      );
      params.push(like, like, like, like, like);
    }

    const where = clauses.join(' AND ');
    const allowedSort: Record<string, string> = {
      name: 'name',
      riskScore: 'risk_score',
      status: 'status',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    };
    const sortCol = allowedSort[opts.sortBy ?? 'updatedAt'] ?? 'updated_at';
    const sortDir = opts.sortDir === 'asc' ? 'ASC' : 'DESC';

    const countRow = this.db.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM agents WHERE ${where}`)
      .get(...params) as { cnt: number };

    const offset = (opts.page - 1) * opts.pageSize;
    const rows = this.db.conn
      .prepare(
        `SELECT * FROM agents WHERE ${where}
         ORDER BY ${sortCol} ${sortDir}
         LIMIT ? OFFSET ?`,
      )
      .all(...params, opts.pageSize, offset) as Array<Record<string, unknown>>;

    return {
      items: rows.map(mapAgentRow),
      total: countRow.cnt,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }

  getById(agentId: string, organizationId: string) {
    const row = this.db.conn
      .prepare('SELECT * FROM agents WHERE id = ? AND organization_id = ?')
      .get(agentId, organizationId) as Record<string, unknown> | undefined;
    if (!row) throw notFound('Agent not found.');

    const capabilities = this.db.conn
      .prepare('SELECT * FROM agent_capabilities WHERE agent_id = ? ORDER BY created_at ASC')
      .all(agentId) as Array<Record<string, unknown>>;

    const permissions = this.db.conn
      .prepare('SELECT * FROM agent_permissions WHERE agent_id = ? ORDER BY created_at ASC')
      .all(agentId) as Array<Record<string, unknown>>;

    const versions = this.db.conn
      .prepare(
        `SELECT id, version, config_hash, summary, created_at
         FROM agent_versions
         WHERE agent_id = ? AND organization_id = ?
         ORDER BY created_at DESC`,
      )
      .all(agentId, organizationId) as Array<Record<string, unknown>>;

    const assessments = this.assessments.getAssessmentsForAgent(agentId, organizationId);

    return {
      ...mapAgentRow(row),
      capabilities: capabilities.map((c) => ({
        id: String(c.id),
        name: String(c.name),
        category: String(c.category),
        description: String(c.description),
        tools: JSON.parse(String(c.tools_json)) as string[],
        requiredPermissions: JSON.parse(String(c.required_permissions_json)) as string[],
        dataAccess: String(c.data_access),
        declaredRisk: String(c.declared_risk),
        evidenceRef: c.evidence_ref ? String(c.evidence_ref) : null,
        createdAt: String(c.created_at),
      })),
      permissions: permissions.map((p) => ({
        id: String(p.id),
        resource: String(p.resource),
        category: String(p.category),
        scope: String(p.scope),
        excessive: Boolean(p.excessive),
        leastPrivilegeRecommendation: p.least_privilege_recommendation
          ? String(p.least_privilege_recommendation)
          : null,
        createdAt: String(p.created_at),
      })),
      versions: versions.map((v) => ({
        id: String(v.id),
        version: String(v.version),
        configHash: String(v.config_hash),
        summary: String(v.summary),
        createdAt: String(v.created_at),
      })),
      assessments,
    };
  }

  update(
    agentId: string,
    organizationId: string,
    actorId: string,
    actorName: string,
    patch: {
      name?: string;
      description?: string;
      developerName?: string;
      developerEmail?: string;
      domain?: string;
      framework?: string;
      modelProvider?: string;
      modelIdentifier?: string;
      environment?: 'development' | 'staging' | 'production';
      version?: string;
      dataClassification?: 'public' | 'internal' | 'confidential' | 'regulated';
      controls?: AgentControls;
      summary?: string;
    },
    correlationId?: string,
  ) {
    return this.db.transaction(() => {
      const current = this.db.conn
        .prepare('SELECT * FROM agents WHERE id = ? AND organization_id = ?')
        .get(agentId, organizationId) as Record<string, unknown> | undefined;
      if (!current) throw notFound('Agent not found.');

      const nextDomain = (patch.domain ?? String(current.domain)).trim().toLowerCase();
      const domainChanged = nextDomain !== String(current.domain);
      const nextControls = patch.controls ?? (JSON.parse(String(current.controls_json)) as AgentControls);
      const now = new Date().toISOString();

      this.db.conn
        .prepare(
          `UPDATE agents
           SET name = ?, description = ?, developer_name = ?, developer_email = ?,
               domain = ?, domain_verified = ?, identity_verified = ?,
               framework = ?, model_provider = ?, model_identifier = ?,
               environment = ?, version = ?, data_classification = ?,
               behavior_monitored = ?, controls_json = ?, updated_at = ?
           WHERE id = ? AND organization_id = ?`,
        )
        .run(
          (patch.name ?? String(current.name)).trim(),
          (patch.description ?? String(current.description)).trim(),
          (patch.developerName ?? String(current.developer_name)).trim(),
          (patch.developerEmail ?? String(current.developer_email)).trim().toLowerCase(),
          nextDomain,
          domainChanged ? 0 : Number(current.domain_verified),
          domainChanged ? 0 : Number(current.identity_verified),
          (patch.framework ?? String(current.framework)).trim(),
          (patch.modelProvider ?? String(current.model_provider)).trim(),
          (patch.modelIdentifier ?? String(current.model_identifier)).trim(),
          patch.environment ?? String(current.environment),
          (patch.version ?? String(current.version)).trim(),
          patch.dataClassification ?? String(current.data_classification),
          nextControls.runtimeTelemetryEnabled ? 1 : 0,
          JSON.stringify(nextControls),
          now,
          agentId,
          organizationId,
        );

      this.recordVersionSnapshot(
        agentId,
        organizationId,
        actorId,
        patch.summary?.trim() || `Updated configuration (v${(patch.version ?? String(current.version)).trim()})`,
      );

      this.audit.append({
        organizationId,
        agentId,
        actorId,
        actorName,
        eventType: 'agent.updated',
        previousState: `v${current.version} (${current.model_identifier})`,
        newState: `v${(patch.version ?? String(current.version)).trim()} (${(patch.modelIdentifier ?? String(current.model_identifier)).trim()})${domainChanged ? ' [domain changed: verification reset]' : ''}`,
        correlationId,
      });

      this.assessments.runAssessment({
        organizationId,
        agentId,
        actorId,
        actorName,
        reason: 'Reassessment after configuration update',
        transitionToReview: domainChanged || Boolean(patch.controls),
        correlationId,
      });

      return this.getById(agentId, organizationId);
    });
  }

  addCapability(input: {
    agentId: string;
    organizationId: string;
    actorId: string;
    actorName: string;
    name: string;
    category: string;
    description: string;
    tools: string[];
    requiredPermissions: string[];
    dataAccess: 'public' | 'internal' | 'confidential' | 'regulated';
    declaredRisk: 'low' | 'moderate' | 'high' | 'critical';
    evidenceRef?: string;
    correlationId?: string;
  }) {
    return this.db.transaction(() => {
      const exists = this.db.conn
        .prepare('SELECT id FROM agents WHERE id = ? AND organization_id = ?')
        .get(input.agentId, input.organizationId);
      if (!exists) throw notFound('Agent not found.');

      const capId = generateId('cap');
      const now = new Date().toISOString();
      this.db.conn
        .prepare(
          `INSERT INTO agent_capabilities (
             id, agent_id, name, category, description, tools_json,
             required_permissions_json, data_access, declared_risk, evidence_ref, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          capId,
          input.agentId,
          input.name.trim(),
          input.category,
          input.description.trim(),
          JSON.stringify(input.tools),
          JSON.stringify(input.requiredPermissions),
          input.dataAccess,
          input.declaredRisk,
          input.evidenceRef ?? null,
          now,
        );

      this.recordVersionSnapshot(
        input.agentId,
        input.organizationId,
        input.actorId,
        `Added capability: ${input.name.trim()} (${input.category})`,
      );
      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'capability.added',
        previousState: 'manifest',
        newState: `${input.name.trim()} (${input.category})`,
        evidenceRef: `capability://${capId}`,
        correlationId: input.correlationId,
      });
      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Capability added: ${input.name.trim()}`,
        transitionToReview: true,
        correlationId: input.correlationId,
      });
      return this.getById(input.agentId, input.organizationId);
    });
  }

  removeCapability(input: {
    agentId: string;
    organizationId: string;
    capabilityId: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    return this.db.transaction(() => {
      const cap = this.db.conn
        .prepare(
          `SELECT c.id, c.name FROM agent_capabilities c
           JOIN agents a ON a.id = c.agent_id
           WHERE c.id = ? AND c.agent_id = ? AND a.organization_id = ?`,
        )
        .get(input.capabilityId, input.agentId, input.organizationId) as
        | { id: string; name: string }
        | undefined;
      if (!cap) throw notFound('Capability not found.');

      this.db.conn.prepare('DELETE FROM agent_capabilities WHERE id = ?').run(cap.id);
      this.recordVersionSnapshot(
        input.agentId,
        input.organizationId,
        input.actorId,
        `Removed capability: ${cap.name}`,
      );
      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'capability.removed',
        previousState: cap.name,
        newState: 'removed',
        correlationId: input.correlationId,
      });
      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Capability removed: ${cap.name}`,
        correlationId: input.correlationId,
      });
      return this.getById(input.agentId, input.organizationId);
    });
  }

  addPermission(input: {
    agentId: string;
    organizationId: string;
    actorId: string;
    actorName: string;
    resource: string;
    category: string;
    scope: string;
    excessive?: boolean;
    leastPrivilegeRecommendation?: string;
    correlationId?: string;
  }) {
    return this.db.transaction(() => {
      const exists = this.db.conn
        .prepare('SELECT id FROM agents WHERE id = ? AND organization_id = ?')
        .get(input.agentId, input.organizationId);
      if (!exists) throw notFound('Agent not found.');

      const permId = generateId('prm');
      const now = new Date().toISOString();
      this.db.conn
        .prepare(
          `INSERT INTO agent_permissions (
             id, agent_id, resource, category, scope, excessive,
             least_privilege_recommendation, created_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          permId,
          input.agentId,
          input.resource.trim(),
          input.category,
          input.scope.trim(),
          input.excessive ? 1 : 0,
          input.leastPrivilegeRecommendation ?? null,
          now,
        );

      this.recordVersionSnapshot(
        input.agentId,
        input.organizationId,
        input.actorId,
        `Added permission: ${input.resource.trim()} (${input.category})`,
      );
      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'permission.added',
        previousState: 'manifest',
        newState: `${input.resource.trim()} (${input.category})`,
        evidenceRef: `permission://${permId}`,
        correlationId: input.correlationId,
      });
      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Permission added: ${input.resource.trim()}`,
        transitionToReview: true,
        correlationId: input.correlationId,
      });
      return this.getById(input.agentId, input.organizationId);
    });
  }

  removePermission(input: {
    agentId: string;
    organizationId: string;
    permissionId: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    return this.db.transaction(() => {
      const perm = this.db.conn
        .prepare(
          `SELECT p.id, p.resource FROM agent_permissions p
           JOIN agents a ON a.id = p.agent_id
           WHERE p.id = ? AND p.agent_id = ? AND a.organization_id = ?`,
        )
        .get(input.permissionId, input.agentId, input.organizationId) as
        | { id: string; resource: string }
        | undefined;
      if (!perm) throw notFound('Permission not found.');

      this.db.conn.prepare('DELETE FROM agent_permissions WHERE id = ?').run(perm.id);
      this.recordVersionSnapshot(
        input.agentId,
        input.organizationId,
        input.actorId,
        `Removed permission: ${perm.resource}`,
      );
      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'permission.removed',
        previousState: perm.resource,
        newState: 'removed',
        correlationId: input.correlationId,
      });
      this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Permission removed: ${perm.resource}`,
        correlationId: input.correlationId,
      });
      return this.getById(input.agentId, input.organizationId);
    });
  }

  delete(
    agentId: string,
    organizationId: string,
    actorId: string,
    actorName: string,
    correlationId?: string,
  ) {
    return this.db.transaction(() => {
      const existing = this.db.conn
        .prepare('SELECT id, name, kya_id FROM agents WHERE id = ? AND organization_id = ?')
        .get(agentId, organizationId) as { id: string; name: string; kya_id: string } | undefined;
      if (!existing) throw notFound('Agent not found.');

      this.db.conn.prepare('DELETE FROM agents WHERE id = ? AND organization_id = ?').run(agentId, organizationId);
      this.audit.append({
        organizationId,
        agentId: null,
        actorId,
        actorName,
        eventType: 'agent.deleted',
        previousState: `${existing.name} (${existing.kya_id})`,
        newState: 'deleted',
        correlationId,
      });
      return { deleted: true, id: agentId };
    });
  }

  private recordVersionSnapshot(
    agentId: string,
    organizationId: string,
    actorId: string | null,
    summary: string,
  ) {
    const agent = this.db.conn
      .prepare('SELECT * FROM agents WHERE id = ? AND organization_id = ?')
      .get(agentId, organizationId) as Record<string, unknown>;
    const caps = this.db.conn
      .prepare('SELECT name, category, data_access, tools_json FROM agent_capabilities WHERE agent_id = ? ORDER BY name ASC')
      .all(agentId) as Array<Record<string, unknown>>;
    const perms = this.db.conn
      .prepare('SELECT resource, category, scope, excessive FROM agent_permissions WHERE agent_id = ? ORDER BY resource ASC')
      .all(agentId) as Array<Record<string, unknown>>;

    const snapshot = {
      version: agent.version,
      modelProvider: agent.model_provider,
      modelIdentifier: agent.model_identifier,
      framework: agent.framework,
      environment: agent.environment,
      dataClassification: agent.data_classification,
      controls: JSON.parse(String(agent.controls_json)),
      capabilities: caps.map((c) => ({
        name: c.name,
        category: c.category,
        dataAccess: c.data_access,
        tools: JSON.parse(String(c.tools_json)),
      })),
      permissions: perms.map((p) => ({
        resource: p.resource,
        category: p.category,
        scope: p.scope,
        excessive: Boolean(p.excessive),
      })),
    };

    const configHash = sha256Hex(canonicalizeJson(snapshot));
    this.db.conn
      .prepare(
        `INSERT INTO agent_versions (
           id, agent_id, organization_id, version, config_hash,
           snapshot_json, summary, created_by_user_id, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        generateId('ver'),
        agentId,
        organizationId,
        String(agent.version),
        configHash,
        JSON.stringify(snapshot),
        summary,
        actorId,
        new Date().toISOString(),
      );
  }
}

export function mapAgentRow(r: Record<string, unknown>): AgentSummaryDto {
  return {
    id: String(r.id),
    kyaId: String(r.kya_id),
    organizationId: String(r.organization_id),
    developerName: String(r.developer_name),
    developerEmail: String(r.developer_email),
    domain: String(r.domain),
    domainVerified: Boolean(r.domain_verified),
    ownershipMethod: String(r.ownership_method),
    name: String(r.name),
    description: String(r.description),
    framework: String(r.framework),
    modelProvider: String(r.model_provider),
    modelIdentifier: String(r.model_identifier),
    environment: String(r.environment) as AgentSummaryDto['environment'],
    version: String(r.version),
    status: String(r.status),
    identityVerified: Boolean(r.identity_verified),
    configurationAssessed: Boolean(r.configuration_assessed),
    behaviorMonitored: Boolean(r.behavior_monitored),
    dataClassification: String(r.data_classification) as AgentSummaryDto['dataClassification'],
    riskScore: Number(r.risk_score),
    riskClassification: String(r.risk_classification) as AgentSummaryDto['riskClassification'],
    controls: JSON.parse(String(r.controls_json)) as AgentControls,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}
