import type { KyaDatabase } from '../../db/database.ts';
import { generateId } from '../../core/crypto.ts';
import { notFound } from '../../core/errors.ts';
import type { AuditService } from '../audit/auditService.ts';
import type { AssessmentService } from '../assessments/assessmentService.ts';
import type { DeveloperService } from '../developers/developerService.ts';

export class MonitoringService {
  private readonly db: KyaDatabase;
  private readonly audit: AuditService;
  private readonly assessments: AssessmentService;
  private readonly developers: DeveloperService;

  constructor(
    db: KyaDatabase,
    audit: AuditService,
    assessments: AssessmentService,
    developers: DeveloperService,
  ) {
    this.db = db;
    this.audit = audit;
    this.assessments = assessments;
    this.developers = developers;
  }

  ingestManifestEvent(input: {
    organizationId: string;
    agentId: string;
    actorId: string | null;
    actorName: string;
    reportedVersion?: string;
    reportedModelIdentifier?: string;
    reportedTools?: string[];
    reportedPermissions?: string[];
    correlationId?: string;
  }) {
    const result = this.db.transaction(() => {
      const agent = this.db.conn
        .prepare('SELECT * FROM agents WHERE id = ? AND organization_id = ?')
        .get(input.agentId, input.organizationId) as Record<string, unknown> | undefined;
      if (!agent) throw notFound('Agent not found.');

      const caps = this.db.conn
        .prepare('SELECT tools_json FROM agent_capabilities WHERE agent_id = ?')
        .all(input.agentId) as Array<{ tools_json: string }>;
      const perms = this.db.conn
        .prepare('SELECT resource FROM agent_permissions WHERE agent_id = ?')
        .all(input.agentId) as Array<{ resource: string }>;

      const registeredTools = new Set<string>();
      for (const c of caps) {
        for (const t of JSON.parse(c.tools_json) as string[]) {
          registeredTools.add(t);
        }
      }
      const registeredPerms = new Set(perms.map((p) => p.resource));

      const detected: Array<{
        eventType: string;
        severity: 'low' | 'moderate' | 'high' | 'critical';
        summary: string;
        previousValue: string;
        newValue: string;
      }> = [];

      if (input.reportedModelIdentifier && input.reportedModelIdentifier !== String(agent.model_identifier)) {
        detected.push({
          eventType: 'model_identifier_drift',
          severity: 'high',
          summary: 'Runtime telemetry reported a different underlying model than registered.',
          previousValue: String(agent.model_identifier),
          newValue: input.reportedModelIdentifier,
        });
      }

      if (input.reportedVersion && input.reportedVersion !== String(agent.version)) {
        detected.push({
          eventType: 'agent_version_drift',
          severity: 'moderate',
          summary: 'Runtime agent version differs from the latest assessed manifest.',
          previousValue: String(agent.version),
          newValue: input.reportedVersion,
        });
      }

      const unexpectedTools = (input.reportedTools ?? []).filter((t) => !registeredTools.has(t));
      if (unexpectedTools.length > 0) {
        detected.push({
          eventType: 'undeclared_tool_observed',
          severity: 'high',
          summary: `Observed ${unexpectedTools.length} tool(s) not declared in the agent manifest.`,
          previousValue: Array.from(registeredTools).join(', ') || 'none',
          newValue: unexpectedTools.join(', '),
        });
      }

      const unexpectedPerms = (input.reportedPermissions ?? []).filter((p) => !registeredPerms.has(p));
      if (unexpectedPerms.length > 0) {
        detected.push({
          eventType: 'undeclared_permission_observed',
          severity: 'critical',
          summary: `Observed ${unexpectedPerms.length} permission scope(s) outside the declared manifest.`,
          previousValue: Array.from(registeredPerms).join(', ') || 'none',
          newValue: unexpectedPerms.join(', '),
        });
      }

      const now = new Date().toISOString();
      this.db.conn
        .prepare('UPDATE agents SET behavior_monitored = 1, updated_at = ? WHERE id = ?')
        .run(now, input.agentId);

      if (detected.length === 0) {
        this.audit.append({
          organizationId: input.organizationId,
          agentId: input.agentId,
          actorId: input.actorId,
          actorName: input.actorName,
          eventType: 'monitoring.heartbeat_clean',
          previousState: 'monitored',
          newState: 'no drift detected against registered manifest',
          correlationId: input.correlationId,
        });
        return { driftDetected: false, events: [], reassessmentId: null };
      }

      const hasHighOrCritical = detected.some(
        (d) => d.severity === 'high' || d.severity === 'critical',
      );

      // Reassess automatically when manifest drift occurs
      const reassessment = this.assessments.runAssessment({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        reason: `Auto-reassessment triggered by ${detected.length} monitoring drift event(s)`,
        transitionToReview: hasHighOrCritical,
        correlationId: input.correlationId,
      });

      const createdEvents = detected.map((d) => {
        const id = generateId('mon');
        this.db.conn
          .prepare(
            `INSERT INTO monitoring_events (
               id, organization_id, agent_id, agent_name, event_type, severity,
               summary, previous_value, new_value, reassessment_id, acknowledged, created_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          )
          .run(
            id,
            input.organizationId,
            input.agentId,
            String(agent.name),
            d.eventType,
            d.severity,
            d.summary,
            d.previousValue,
            d.newValue,
            reassessment.id,
            now,
          );
        return {
          id,
          agentId: input.agentId,
          agentName: String(agent.name),
          ...d,
          reassessmentId: reassessment.id,
          acknowledged: false,
          createdAt: now,
        };
      });

      this.audit.append({
        organizationId: input.organizationId,
        agentId: input.agentId,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'monitoring.drift_detected',
        previousState: String(agent.status),
        newState: `${detected.length} drift event(s), reassessment=${reassessment.id}`,
        evidenceRef: `assessment://${reassessment.id}`,
        correlationId: input.correlationId,
      });

      return {
        driftDetected: true,
        events: createdEvents,
        reassessmentId: reassessment.id,
      };
    });

    if (result.driftDetected) {
      void this.developers.dispatchEvent(input.organizationId, 'monitoring.drift_detected', {
        agentId: input.agentId,
        reassessmentId: result.reassessmentId,
        eventCount: result.events.length,
        events: result.events.map((e) => ({
          id: e.id,
          type: e.eventType,
          severity: e.severity,
          summary: e.summary,
        })),
      });
    }

    return result;
  }

  listEvents(
    organizationId: string,
    opts: { severity?: string; acknowledged?: string; agentId?: string; page: number; pageSize: number },
  ) {
    const clauses: string[] = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];

    if (opts.severity && opts.severity !== 'all') {
      clauses.push('severity = ?');
      params.push(opts.severity);
    }
    if (opts.acknowledged === 'true' || opts.acknowledged === '1') {
      clauses.push('acknowledged = 1');
    } else if (opts.acknowledged === 'false' || opts.acknowledged === '0') {
      clauses.push('acknowledged = 0');
    }
    if (opts.agentId) {
      clauses.push('agent_id = ?');
      params.push(opts.agentId);
    }

    const where = clauses.join(' AND ');
    const countRow = this.db.conn
      .prepare(`SELECT COUNT(*) AS cnt FROM monitoring_events WHERE ${where}`)
      .get(...params) as { cnt: number };

    const offset = (opts.page - 1) * opts.pageSize;
    const rows = this.db.conn
      .prepare(
        `SELECT * FROM monitoring_events WHERE ${where}
         ORDER BY created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(...params, opts.pageSize, offset) as Array<Record<string, unknown>>;

    return {
      items: rows.map((r) => ({
        id: String(r.id),
        agentId: String(r.agent_id),
        agentName: String(r.agent_name),
        eventType: String(r.event_type),
        severity: String(r.severity) as 'low' | 'moderate' | 'high' | 'critical',
        summary: String(r.summary),
        previousValue: String(r.previous_value),
        newValue: String(r.new_value),
        reassessmentId: r.reassessment_id ? String(r.reassessment_id) : null,
        acknowledged: Boolean(r.acknowledged),
        acknowledgedAt: r.acknowledged_at ? String(r.acknowledged_at) : null,
        createdAt: String(r.created_at),
      })),
      total: countRow.cnt,
      page: opts.page,
      pageSize: opts.pageSize,
    };
  }

  acknowledgeEvent(input: {
    organizationId: string;
    eventId: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    const row = this.db.conn
      .prepare(
        'SELECT id, agent_id, event_type, acknowledged FROM monitoring_events WHERE id = ? AND organization_id = ?',
      )
      .get(input.eventId, input.organizationId) as
      | { id: string; agent_id: string; event_type: string; acknowledged: number }
      | undefined;
    if (!row) throw notFound('Monitoring event not found.');
    if (row.acknowledged) return { id: row.id, acknowledged: true };

    const now = new Date().toISOString();
    this.db.transaction(() => {
      this.db.conn
        .prepare(
          `UPDATE monitoring_events
           SET acknowledged = 1, acknowledged_by_user_id = ?, acknowledged_at = ?
           WHERE id = ?`,
        )
        .run(input.actorId, now, row.id);

      this.audit.append({
        organizationId: input.organizationId,
        agentId: row.agent_id,
        actorId: input.actorId,
        actorName: input.actorName,
        eventType: 'monitoring.event_acknowledged',
        previousState: 'unacknowledged',
        newState: `acknowledged (${row.event_type})`,
        evidenceRef: `monitoring://${row.id}`,
        correlationId: input.correlationId,
      });
    });

    return { id: row.id, acknowledged: true, acknowledgedAt: now };
  }
}
