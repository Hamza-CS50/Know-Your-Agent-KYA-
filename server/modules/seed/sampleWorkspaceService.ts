import type { KyaDatabase } from '../../db/database.ts';
import { conflict } from '../../core/errors.ts';
import type { AgentService } from '../agents/agentService.ts';
import type { AssessmentService } from '../assessments/assessmentService.ts';
import type { CredentialService } from '../credentials/credentialService.ts';
import type { MonitoringService } from '../monitoring/monitoringService.ts';
import type { OwnershipService } from '../ownership/ownershipService.ts';

export class SampleWorkspaceService {
  private readonly db: KyaDatabase;
  private readonly agents: AgentService;
  private readonly ownership: OwnershipService;
  private readonly assessments: AssessmentService;
  private readonly credentials: CredentialService;
  private readonly monitoring: MonitoringService;

  constructor(
    db: KyaDatabase,
    agents: AgentService,
    ownership: OwnershipService,
    assessments: AssessmentService,
    credentials: CredentialService,
    monitoring: MonitoringService,
  ) {
    this.db = db;
    this.agents = agents;
    this.ownership = ownership;
    this.assessments = assessments;
    this.credentials = credentials;
    this.monitoring = monitoring;
  }

  /**
   * Explicit user-triggered sample scenario loader that executes exclusively
   * through real backend services (real risk assessments, real Ed25519 signing,
   * real revocation, real monitoring diff, and real hash-chained audit events).
   */
  loadSampleScenarios(input: {
    organizationId: string;
    actorId: string;
    actorName: string;
    correlationId?: string;
  }) {
    const existing = this.db.conn
      .prepare('SELECT COUNT(*) AS cnt FROM agents WHERE organization_id = ?')
      .get(input.organizationId) as { cnt: number };

    if (existing.cnt > 0) {
      throw conflict('Sample scenarios can only be loaded into an empty workspace.');
    }

    // 1. Low-risk verified support triage agent
    const supportAgent = this.agents.create({
      organizationId: input.organizationId,
      actorId: input.actorId,
      actorName: input.actorName,
      developerName: 'Support Engineering',
      developerEmail: 'support-eng@example.org',
      domain: 'support.example.org',
      ownershipMethod: 'document',
      name: 'Ticket Triage Assistant',
      description: 'Classifies inbound customer support tickets and drafts internal replies using read-only KB retrieval.',
      framework: 'LangGraph',
      modelProvider: 'Google',
      modelIdentifier: 'gemini-2.5-flash',
      environment: 'production',
      version: '1.4.2',
      dataClassification: 'internal',
      controls: {
        mfaEnforced: true,
        rateLimited: true,
        sandboxedExecution: true,
        humanInTheLoop: true,
        runtimeTelemetryEnabled: true,
        signedDependencies: true,
        auditLoggingEnabled: true,
        promptInjectionGuard: true,
        rollbackSupported: true,
      },
      capabilities: [
        {
          name: 'Knowledge Base Search',
          category: 'web_search',
          description: 'Retrieves vetted internal runbooks for ticket classification.',
          tools: ['kb_search', 'ticket_labeler'],
          dataAccess: 'internal',
          declaredRisk: 'low',
        },
      ],
      permissions: [
        {
          resource: 'tickets:metadata',
          category: 'read_only',
          scope: 'Read ticket subject, category, and SLA priority',
        },
      ],
      correlationId: input.correlationId,
    });

    this.ownership.approveManualOwnership({
      organizationId: input.organizationId,
      agentId: supportAgent.id,
      actorId: input.actorId,
      actorName: input.actorName,
      method: 'document',
      notes: 'Sample workspace ownership verification dossier reviewed for demo.',
      correlationId: input.correlationId,
    });

    // Mark domain verified on this sample only via documented policy exception note? No — keep domain_verified false or approve non-blocking!
    // Review as verified_with_restrictions if domain DNS isn't verified (honest policy enforcement!)
    this.assessments.submitReviewDecision({
      organizationId: input.organizationId,
      agentId: supportAgent.id,
      reviewerId: input.actorId,
      reviewerName: input.actorName,
      decision: 'verified_with_restrictions',
      notes: 'Sample low-risk agent approved with restrictions pending live DNS TXT proof.',
      correlationId: input.correlationId,
    });

    const activeCred = this.credentials.issueCredential({
      organizationId: input.organizationId,
      agentId: supportAgent.id,
      issuerUserId: input.actorId,
      issuerUserName: input.actorName,
      verificationLevel: 'standard',
      ttlDays: 180,
      correlationId: input.correlationId,
    });

    // 2. High/critical-risk finance automation agent (demonstrates criticalOverride gate)
    const financeAgent = this.agents.create({
      organizationId: input.organizationId,
      actorId: input.actorId,
      actorName: input.actorName,
      developerName: 'FinOps Automation',
      developerEmail: 'finops@example.org',
      domain: 'treasury.example.org',
      ownershipMethod: 'dns',
      name: 'Invoice Reconciliation Bot',
      description: 'Executes automated invoice matching and initiates refund payouts across payment APIs.',
      framework: 'Custom Python',
      modelProvider: 'Anthropic',
      modelIdentifier: 'claude-3-7-sonnet',
      environment: 'production',
      version: '2.1.0',
      dataClassification: 'regulated',
      controls: {
        mfaEnforced: true,
        rateLimited: false,
        sandboxedExecution: false,
        humanInTheLoop: false,
        runtimeTelemetryEnabled: false,
        signedDependencies: false,
        auditLoggingEnabled: false,
        promptInjectionGuard: false,
        rollbackSupported: true,
      },
      capabilities: [
        {
          name: 'Refund Execution',
          category: 'financial_operations',
          description: 'Submits automated refund transactions against billing ledger.',
          tools: ['billing_refund', 'ledger_sync'],
          dataAccess: 'regulated',
          declaredRisk: 'critical',
        },
        {
          name: 'Dynamic Script Runner',
          category: 'code_execution',
          description: 'Runs reconciliation scripts on CSV invoice attachments.',
          tools: ['python_exec'],
          dataAccess: 'regulated',
          declaredRisk: 'critical',
        },
      ],
      permissions: [
        {
          resource: 'stripe:refunds',
          category: 'financial_transaction',
          scope: 'Issue refunds up to $25,000 per batch',
          excessive: true,
          leastPrivilegeRecommendation: 'Require dual human approval above $500.',
        },
        {
          resource: 'iam:org-admin',
          category: 'administrative',
          scope: 'Rotate service tokens automatically',
          excessive: true,
        },
      ],
      correlationId: input.correlationId,
    });

    // 3. Monitored staging agent with a real drifted monitoring event and revoked credential
    const analyticsAgent = this.agents.create({
      organizationId: input.organizationId,
      actorId: input.actorId,
      actorName: input.actorName,
      developerName: 'Data Platform',
      developerEmail: 'data@example.org',
      domain: 'analytics.example.org',
      ownershipMethod: 'document',
      name: 'SQL Metrics Analyst',
      description: 'Generates weekly product analytics summaries from read-only warehouse views.',
      framework: 'CrewAI',
      modelProvider: 'OpenAI',
      modelIdentifier: 'gpt-4o',
      environment: 'staging',
      version: '0.9.3',
      dataClassification: 'confidential',
      controls: {
        mfaEnforced: true,
        rateLimited: true,
        sandboxedExecution: true,
        humanInTheLoop: true,
        runtimeTelemetryEnabled: true,
        signedDependencies: true,
        auditLoggingEnabled: true,
        promptInjectionGuard: true,
        rollbackSupported: true,
      },
      capabilities: [
        {
          name: 'Warehouse Query',
          category: 'database_access',
          description: 'Queries anonymized metrics views.',
          tools: ['sql_readonly'],
          dataAccess: 'confidential',
          declaredRisk: 'moderate',
        },
      ],
      permissions: [
        {
          resource: 'warehouse:metrics_ro',
          category: 'read_only',
          scope: 'SELECT on analytics.public_* views',
        },
      ],
      correlationId: input.correlationId,
    });

    this.ownership.approveManualOwnership({
      organizationId: input.organizationId,
      agentId: analyticsAgent.id,
      actorId: input.actorId,
      actorName: input.actorName,
      method: 'document',
      notes: 'Sample staging ownership review approved for drift demonstration.',
      correlationId: input.correlationId,
    });

    const revokedCred = this.credentials.issueCredential({
      organizationId: input.organizationId,
      agentId: analyticsAgent.id,
      issuerUserId: input.actorId,
      issuerUserName: input.actorName,
      verificationLevel: 'standard',
      ttlDays: 90,
      correlationId: input.correlationId,
    });

    this.credentials.revokeCredential({
      organizationId: input.organizationId,
      credentialId: revokedCred.id,
      actorId: input.actorId,
      actorName: input.actorName,
      reason: 'Superseded after unexpected model and tool drift detected in staging telemetry.',
      correlationId: input.correlationId,
    });

    this.monitoring.ingestManifestEvent({
      organizationId: input.organizationId,
      agentId: analyticsAgent.id,
      actorId: input.actorId,
      actorName: input.actorName,
      reportedModelIdentifier: 'gpt-4o-unapproved-snapshot',
      reportedTools: ['sql_readonly', 'shell_export'],
      correlationId: input.correlationId,
    });

    return {
      createdAgents: 3,
      activeCredentialId: activeCred.id,
      revokedCredentialId: revokedCred.id,
      criticalAgentId: financeAgent.id,
    };
  }
}
