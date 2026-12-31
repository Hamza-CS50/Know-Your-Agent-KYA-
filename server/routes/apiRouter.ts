import express, { type Request, type Response } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.ts';
import type { KyaDatabase } from '../db/database.ts';
import { asyncHandler, badRequest, unauthorized } from '../core/errors.ts';
import {
  CapabilityInputSchema,
  ControlsSchema,
  DataClassificationSchema,
  EnvironmentSchema,
  OwnershipMethodSchema,
  PermissionInputSchema,
  RoleSchema,
  SafeIdSchema,
  parsePagination,
} from '../core/validation.ts';
import {
  ADMIN_ROLES,
  REVIEWER_ROLES,
  SESSION_COOKIE_NAME,
  WRITER_ROLES,
  createAuthMiddleware,
} from '../middleware/auth.ts';
import {
  aiRateLimit,
  apiRateLimit,
  authRateLimit,
  publicVerifyRateLimit,
} from '../middleware/rateLimit.ts';
import { AuditService } from '../modules/audit/auditService.ts';
import { KeyService } from '../modules/keys/keyService.ts';
import { AuthService } from '../modules/auth/authService.ts';
import { OrgService } from '../modules/organizations/orgService.ts';
import { DeveloperService } from '../modules/developers/developerService.ts';
import { AssessmentService } from '../modules/assessments/assessmentService.ts';
import { AgentService } from '../modules/agents/agentService.ts';
import { OwnershipService } from '../modules/ownership/ownershipService.ts';
import { CredentialService } from '../modules/credentials/credentialService.ts';
import { MonitoringService } from '../modules/monitoring/monitoringService.ts';
import { SampleWorkspaceService } from '../modules/seed/sampleWorkspaceService.ts';

function isSecureRequest(req: Request, config: AppConfig): boolean {
  if (req.secure) return true;
  const proto = req.header('x-forwarded-proto');
  if (proto && proto.split(',')[0].trim() === 'https') return true;
  return config.isProduction;
}

function setSessionCookie(req: Request, res: Response, token: string, config: AppConfig): void {
  const maxAgeSec = Math.floor(config.sessionTtlMs / 1000);
  if (isSecureRequest(req, config)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=${maxAgeSec}`,
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`,
    );
  }
}

function clearSessionCookie(req: Request, res: Response, config: AppConfig): void {
  if (isSecureRequest(req, config)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=0`,
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    );
  }
}

function parseOrThrow<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw badRequest('Validation failed.', parsed.error.flatten().fieldErrors);
  }
  return parsed.data;
}

function actorFromReq(req: Request): {
  orgId: string;
  userId: string;
  actorName: string;
  correlationId?: string;
} {
  if (!req.auth) throw unauthorized();
  return {
    orgId: req.auth.organizationId,
    userId: req.auth.userId ?? req.auth.apiKeyId ?? 'system',
    actorName: req.auth.userDisplayName ?? req.auth.userEmail ?? 'Unknown Actor',
    correlationId: req.correlationId,
  };
}

function extractRawBearerOrCookie(req: Request): string | null {
  const auth = req.header('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  const cookieHeader = req.header('cookie');
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    if (k === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

const RegisterSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  displayName: z.string().trim().min(2).max(100),
  organizationName: z.string().trim().min(2).max(120),
  domain: z.string().trim().max(160).optional(),
});

const LoginSchema = z.object({
  email: z.string().trim().email().max(160),
  password: z.string().min(1).max(128),
});

const CreateAgentSchema = z.object({
  developerName: z.string().trim().min(2).max(120),
  developerEmail: z.string().trim().email().max(160),
  domain: z.string().trim().max(160).default(''),
  ownershipMethod: OwnershipMethodSchema.default('dns'),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(5).max(1500),
  framework: z.string().trim().min(1).max(80),
  modelProvider: z.string().trim().min(1).max(80),
  modelIdentifier: z.string().trim().min(1).max(100),
  environment: EnvironmentSchema,
  version: z.string().trim().min(1).max(32),
  dataClassification: DataClassificationSchema,
  controls: ControlsSchema,
  capabilities: z.array(CapabilityInputSchema).max(20).optional(),
  permissions: z.array(PermissionInputSchema).max(30).optional(),
});

const UpdateAgentSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().min(5).max(1500).optional(),
  developerName: z.string().trim().min(2).max(120).optional(),
  developerEmail: z.string().trim().email().max(160).optional(),
  domain: z.string().trim().max(160).optional(),
  framework: z.string().trim().min(1).max(80).optional(),
  modelProvider: z.string().trim().min(1).max(80).optional(),
  modelIdentifier: z.string().trim().min(1).max(100).optional(),
  environment: EnvironmentSchema.optional(),
  version: z.string().trim().min(1).max(32).optional(),
  dataClassification: DataClassificationSchema.optional(),
  controls: ControlsSchema.optional(),
  summary: z.string().trim().max(240).optional(),
});

const OpenApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'Know Your Agent (KYA) Trust API',
    version: '2.0.0',
    description:
      'Server-authoritative AI agent identity registry, deterministic risk assessment engine, Ed25519 JWS credential issuance, 6-point verification, monitoring drift detection, and hash-chained audit ledger.',
  },
  servers: [{ url: '/api/v1' }],
  paths: {
    '/health': { get: { summary: 'Service health check' } },
    '/public/stats': { get: { summary: 'Non-PII live registry aggregate statistics' } },
    '/public/credentials/{id}': { get: { summary: 'Public credential lookup with live 6-point Ed25519 verification' } },
    '/auth/register': { post: { summary: 'Create organization, owner account, and session' } },
    '/auth/login': { post: { summary: 'Authenticate with email and password' } },
    '/auth/logout': { post: { summary: 'Revoke current session' } },
    '/auth/me': { get: { summary: 'Fetch authenticated user and organization' } },
    '/dashboard': { get: { summary: 'SQL-aggregated dashboard KPIs, trends, and findings' } },
    '/agents': {
      get: { summary: 'List agents with server-side search, filters, sorting, and pagination' },
      post: { summary: 'Register agent, create version snapshot, and run initial risk assessment' },
    },
    '/agents/{id}': {
      get: { summary: 'Get agent profile with capabilities, permissions, versions, and assessments' },
      patch: { summary: 'Update agent manifest/controls and trigger reassessment' },
      delete: { summary: 'Delete agent record (admin/owner)' },
    },
    '/agents/{id}/ownership/challenges': {
      post: { summary: 'Generate _kya-verify DNS TXT ownership challenge' },
    },
    '/ownership/challenges/{challengeId}/verify': {
      post: { summary: 'Perform live DNS TXT verification lookup' },
    },
    '/agents/{id}/evidence': {
      post: { summary: 'Upload allowlisted evidence artifact (max 2 MB, SHA-256 checksummed)' },
    },
    '/agents/{id}/assessments': {
      post: { summary: 'Re-run deterministic v2.0.0 risk assessment' },
    },
    '/assessments/{assessmentId}/reproduce': {
      post: { summary: 'Re-run engine from recorded inputs to confirm deterministic reproducibility' },
    },
    '/agents/{id}/review': {
      post: { summary: 'Submit policy-gated reviewer decision (reviewer roles only)' },
    },
    '/agents/{id}/ai-analysis': {
      post: { summary: 'Run isolated Gemini advisory analysis (never overrides deterministic score)' },
    },
    '/credentials': {
      get: { summary: 'List issued credentials (paginated)' },
      post: { summary: 'Issue Ed25519 JWS verifiable credential (reviewer roles only)' },
    },
    '/credentials/{id}/revoke': {
      post: { summary: 'Revoke credential permanently (reviewer roles only)' },
    },
    '/integrations/verify-agent': {
      post: { summary: 'Scoped API-key endpoint performing 6-point Ed25519 credential verification' },
    },
    '/integrations/verify-jws': {
      post: { summary: 'Public 6-point verification of a raw submitted Ed25519 JWS token' },
    },
    '/monitoring/events': {
      get: { summary: 'List monitoring drift events (paginated)' },
    },
    '/monitoring/ingest': {
      post: { summary: 'Ingest runtime manifest telemetry and trigger reassessment on drift' },
    },
    '/audit/events': {
      get: { summary: 'List SHA-256 hash-chained audit events (paginated)' },
    },
    '/audit/verify': {
      post: { summary: 'Verify sequential integrity of organization audit hash chain' },
    },
    '/developer/api-keys': {
      get: { summary: 'List active and revoked API keys' },
      post: { summary: 'Create scoped API key (plaintext returned once)' },
    },
    '/developer/webhooks': {
      get: { summary: 'List configured SSRF-safe webhooks' },
      post: { summary: 'Register HMAC-SHA256 webhook endpoint' },
    },
  },
};

export interface KyaServices {
  audit: AuditService;
  keys: KeyService;
  auth: AuthService;
  orgs: OrgService;
  developers: DeveloperService;
  assessments: AssessmentService;
  agents: AgentService;
  ownership: OwnershipService;
  credentials: CredentialService;
  monitoring: MonitoringService;
  samples: SampleWorkspaceService;
}

export function buildServices(db: KyaDatabase, config: AppConfig): KyaServices {
  const audit = new AuditService(db);
  const keys = new KeyService(db, config);
  const auth = new AuthService(db, config, audit);
  const orgs = new OrgService(db, audit);
  const developers = new DeveloperService(db, config, audit);
  const assessments = new AssessmentService(db, config, audit);
  const agents = new AgentService(db, audit, assessments);
  const ownership = new OwnershipService(db, config, audit, assessments);
  const credentials = new CredentialService(db, config, keys, audit, developers);
  const monitoring = new MonitoringService(db, audit, assessments, developers);
  const samples = new SampleWorkspaceService(
    db,
    agents,
    ownership,
    assessments,
    credentials,
    monitoring,
  );
  return {
    audit,
    keys,
    auth,
    orgs,
    developers,
    assessments,
    agents,
    ownership,
    credentials,
    monitoring,
    samples,
  };
}

export function createApiRouter(db: KyaDatabase, config: AppConfig, services: KyaServices) {
  const router = express.Router();
  const { requireAuth, requireRole, requireApiKeyOrSession } = createAuthMiddleware(db);

  // ---- Well-known JWKS endpoint (public) ----
  router.get('/.well-known/jwks.json', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(services.keys.getJwks());
  });

  // ---- Public API v1 ----
  router.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'kya-trust-api',
      version: '2.0.0',
      issuerId: config.issuerId,
      aiConfigured: Boolean(config.geminiApiKey),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/api/v1/openapi.json', (_req, res) => {
    res.json(OpenApiSpec);
  });

  router.get('/api/v1/public/stats', (_req, res) => {
    res.json(services.orgs.getPublicStats());
  });

  router.get(
    '/api/v1/public/credentials/:id',
    publicVerifyRateLimit,
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      const result = services.credentials.getPublicCredentialById(id);
      if (!result.found) {
        res.status(404).json(result);
        return;
      }
      res.json(result);
    }),
  );

  router.post(
    '/api/v1/integrations/verify-jws',
    publicVerifyRateLimit,
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({ jwsToken: z.string().trim().min(20).max(8192) }),
        req.body,
      );
      const verification = services.credentials.verifyExternalToken(body.jwsToken);
      res.status(verification.trusted ? 200 : 200).json(verification);
    }),
  );

  // ---- Auth ----
  router.post(
    '/api/v1/auth/register',
    authRateLimit,
    asyncHandler((req, res) => {
      const body = parseOrThrow(RegisterSchema, req.body);
      const session = services.auth.register({
        ...body,
        correlationId: req.correlationId,
      });
      setSessionCookie(req, res, session.token, config);
      res.status(201).json(session);
    }),
  );

  router.post(
    '/api/v1/auth/login',
    authRateLimit,
    asyncHandler((req, res) => {
      const body = parseOrThrow(LoginSchema, req.body);
      const session = services.auth.login(body);
      setSessionCookie(req, res, session.token, config);
      res.json(session);
    }),
  );

  router.post(
    '/api/v1/auth/logout',
    asyncHandler((req, res) => {
      services.auth.logout(extractRawBearerOrCookie(req));
      clearSessionCookie(req, res, config);
      res.json({ ok: true });
    }),
  );

  router.get(
    '/api/v1/auth/me',
    requireAuth,
    asyncHandler((req, res) => {
      const org = services.orgs.getOrganization(req.auth!.organizationId);
      res.json({
        user: {
          id: req.auth!.userId,
          email: req.auth!.userEmail,
          displayName: req.auth!.userDisplayName,
          role: req.auth!.role,
        },
        organization: {
          id: org.id,
          name: org.name,
          domain: org.domain,
          domainVerified: org.domainVerified,
          plan: org.plan,
        },
      });
    }),
  );

  // ---- Integration API (scoped API key OR authenticated session) ----
  router.post(
    '/api/v1/integrations/verify-agent',
    publicVerifyRateLimit,
    requireApiKeyOrSession('credentials:verify'),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          credentialId: SafeIdSchema,
          expectedAgentId: z.string().trim().max(80).optional(),
          expectedVersion: z.number().int().positive().optional(),
          jwsToken: z.string().trim().max(8192).optional(),
        }),
        req.body,
      );
      const verdict = services.credentials.verifyCredential(body);
      res.json(verdict);
    }),
  );

  router.post(
    '/api/v1/monitoring/ingest',
    apiRateLimit,
    requireApiKeyOrSession('monitoring:write'),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          agentId: SafeIdSchema,
          reportedVersion: z.string().trim().max(32).optional(),
          reportedModelIdentifier: z.string().trim().max(100).optional(),
          reportedTools: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
          reportedPermissions: z.array(z.string().trim().min(1).max(160)).max(30).optional(),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      const result = services.monitoring.ingestManifestEvent({
        organizationId: actor.orgId,
        agentId: body.agentId,
        actorId: req.auth!.userId,
        actorName: actor.actorName,
        reportedVersion: body.reportedVersion,
        reportedModelIdentifier: body.reportedModelIdentifier,
        reportedTools: body.reportedTools,
        reportedPermissions: body.reportedPermissions,
        correlationId: actor.correlationId,
      });
      res.json(result);
    }),
  );

  // ---- Authenticated console API ----
  router.use('/api/v1', apiRateLimit);

  // Dashboard & Organization
  router.get(
    '/api/v1/dashboard',
    requireAuth,
    asyncHandler((req, res) => {
      const q = req.query as Record<string, string | undefined>;
      res.json(
        services.orgs.getDashboardStats(req.auth!.organizationId, {
          status: q.status,
          risk: q.risk,
          environment: q.environment,
          framework: q.framework,
        }),
      );
    }),
  );

  router.get(
    '/api/v1/organization',
    requireAuth,
    asyncHandler((req, res) => {
      res.json(services.orgs.getOrganization(req.auth!.organizationId));
    }),
  );

  router.patch(
    '/api/v1/organization/policy',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          name: z.string().trim().min(2).max(120).optional(),
          domain: z.string().trim().max(160).optional(),
          website: z.string().trim().max(240).optional(),
          autoApproveMaxRisk: z.number().int().min(0).max(100).optional(),
          manualReviewThreshold: z.number().int().min(0).max(100).optional(),
          requireDomainVerificationForProd: z.boolean().optional(),
          defaultCredentialTtlDays: z.number().int().min(7).max(730).optional(),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.json(
        services.orgs.updatePolicy({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/organization/members',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          email: z.string().trim().email().max(160),
          displayName: z.string().trim().min(2).max(100),
          password: z.string().min(8).max(128),
          role: RoleSchema,
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      const member = services.auth.addMember({
        organizationId: actor.orgId,
        actorId: actor.userId,
        actorName: actor.actorName,
        ...body,
        correlationId: actor.correlationId,
      });
      res.status(201).json(member);
    }),
  );

  router.patch(
    '/api/v1/organization/members/:userId',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const targetUserId = parseOrThrow(SafeIdSchema, req.params.userId);
      const body = parseOrThrow(z.object({ role: RoleSchema }), req.body);
      const actor = actorFromReq(req);
      res.json(
        services.auth.updateMemberRole({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          targetUserId,
          role: body.role,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/organization/load-samples',
    requireAuth,
    requireRole(...REVIEWER_ROLES),
    asyncHandler((req, res) => {
      const actor = actorFromReq(req);
      const result = services.samples.loadSampleScenarios({
        organizationId: actor.orgId,
        actorId: actor.userId,
        actorName: actor.actorName,
        correlationId: actor.correlationId,
      });
      res.status(201).json(result);
    }),
  );

  // Agents Registry
  router.get(
    '/api/v1/agents',
    requireAuth,
    asyncHandler((req, res) => {
      const q = req.query as Record<string, unknown>;
      const { page, pageSize } = parsePagination(q);
      res.json(
        services.agents.list(req.auth!.organizationId, {
          search: typeof q.search === 'string' ? q.search : undefined,
          status: typeof q.status === 'string' ? q.status : undefined,
          risk: typeof q.risk === 'string' ? q.risk : undefined,
          environment: typeof q.environment === 'string' ? q.environment : undefined,
          framework: typeof q.framework === 'string' ? q.framework : undefined,
          sortBy: typeof q.sortBy === 'string' ? q.sortBy : undefined,
          sortDir: q.sortDir === 'asc' ? 'asc' : 'desc',
          page,
          pageSize,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/agents',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const body = parseOrThrow(CreateAgentSchema, req.body);
      const actor = actorFromReq(req);
      const agent = services.agents.create({
        organizationId: actor.orgId,
        actorId: actor.userId,
        actorName: actor.actorName,
        ...body,
        correlationId: actor.correlationId,
      });
      res.status(201).json(agent);
    }),
  );

  router.get(
    '/api/v1/agents/:id',
    requireAuth,
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      res.json(services.agents.getById(id, req.auth!.organizationId));
    }),
  );

  router.patch(
    '/api/v1/agents/:id',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(UpdateAgentSchema, req.body);
      const actor = actorFromReq(req);
      res.json(
        services.agents.update(
          id,
          actor.orgId,
          actor.userId,
          actor.actorName,
          body,
          actor.correlationId,
        ),
      );
    }),
  );

  router.delete(
    '/api/v1/agents/:id',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      const actor = actorFromReq(req);
      res.json(
        services.agents.delete(id, actor.orgId, actor.userId, actor.actorName, actor.correlationId),
      );
    }),
  );

  router.post(
    '/api/v1/agents/:id/capabilities',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(CapabilityInputSchema, req.body);
      const actor = actorFromReq(req);
      res.status(201).json(
        services.agents.addCapability({
          agentId,
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.delete(
    '/api/v1/agents/:id/capabilities/:capId',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const capabilityId = parseOrThrow(SafeIdSchema, req.params.capId);
      const actor = actorFromReq(req);
      res.json(
        services.agents.removeCapability({
          agentId,
          organizationId: actor.orgId,
          capabilityId,
          actorId: actor.userId,
          actorName: actor.actorName,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/agents/:id/permissions',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(PermissionInputSchema, req.body);
      const actor = actorFromReq(req);
      res.status(201).json(
        services.agents.addPermission({
          agentId,
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.delete(
    '/api/v1/agents/:id/permissions/:permId',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const permissionId = parseOrThrow(SafeIdSchema, req.params.permId);
      const actor = actorFromReq(req);
      res.json(
        services.agents.removePermission({
          agentId,
          organizationId: actor.orgId,
          permissionId,
          actorId: actor.userId,
          actorName: actor.actorName,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  // Ownership & Evidence
  router.get(
    '/api/v1/agents/:id/ownership',
    requireAuth,
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      res.json({
        challenges: services.ownership.listChallenges(agentId, req.auth!.organizationId),
        evidence: services.ownership.listEvidence(agentId, req.auth!.organizationId),
      });
    }),
  );

  router.post(
    '/api/v1/agents/:id/ownership/challenges',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(z.object({ domain: z.string().trim().min(3).max(160) }), req.body);
      const actor = actorFromReq(req);
      res.status(201).json(
        services.ownership.createChallenge({
          organizationId: actor.orgId,
          agentId,
          domain: body.domain,
          actorId: actor.userId,
          actorName: actor.actorName,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/ownership/challenges/:challengeId/verify',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler(async (req, res) => {
      const challengeId = parseOrThrow(SafeIdSchema, req.params.challengeId);
      const actor = actorFromReq(req);
      const result = await services.ownership.verifyDnsChallenge({
        organizationId: actor.orgId,
        challengeId,
        actorId: actor.userId,
        actorName: actor.actorName,
        correlationId: actor.correlationId,
      });
      res.json(result);
    }),
  );

  router.post(
    '/api/v1/agents/:id/ownership/manual-approve',
    requireAuth,
    requireRole(...REVIEWER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(
        z.object({
          method: z.enum(['document', 'admin_approval', 'third_party']),
          notes: z.string().trim().min(10).max(500),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.json(
        services.ownership.approveManualOwnership({
          organizationId: actor.orgId,
          agentId,
          actorId: actor.userId,
          actorName: actor.actorName,
          method: body.method,
          notes: body.notes,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/agents/:id/evidence',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(
        z.object({
          filename: z.string().trim().min(1).max(160),
          mimeType: z.string().trim().min(3).max(80),
          base64Content: z.string().min(4).max(3_200_000),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.status(201).json(
        services.ownership.uploadEvidence({
          organizationId: actor.orgId,
          agentId,
          actorId: actor.userId,
          actorName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.get(
    '/api/v1/evidence/:evidenceId/download',
    requireAuth,
    asyncHandler((req, res) => {
      const evidenceId = parseOrThrow(SafeIdSchema, req.params.evidenceId);
      const file = services.ownership.getEvidenceFile(evidenceId, req.auth!.organizationId);
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${file.filename.replace(/"/g, '')}"`,
      );
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(file.buffer);
    }),
  );

  // Risk Assessments & Review Center
  router.get(
    '/api/v1/reviews/queue',
    requireAuth,
    asyncHandler((req, res) => {
      res.json({ items: services.assessments.getReviewQueue(req.auth!.organizationId) });
    }),
  );

  router.post(
    '/api/v1/agents/:id/assessments',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(
        z.object({ reason: z.string().trim().max(240).optional() }).optional(),
        req.body,
      );
      const actor = actorFromReq(req);
      res.status(201).json(
        services.assessments.runAssessment({
          organizationId: actor.orgId,
          agentId,
          actorId: actor.userId,
          actorName: actor.actorName,
          reason: body?.reason,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/assessments/:assessmentId/reproduce',
    requireAuth,
    asyncHandler((req, res) => {
      const assessmentId = parseOrThrow(SafeIdSchema, req.params.assessmentId);
      res.json(
        services.assessments.reproduceAssessment(assessmentId, req.auth!.organizationId),
      );
    }),
  );

  router.post(
    '/api/v1/agents/:id/review',
    requireAuth,
    requireRole(...REVIEWER_ROLES),
    asyncHandler((req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(
        z.object({
          decision: z.enum(['verified', 'verified_with_restrictions', 'rejected']),
          notes: z.string().trim().min(5).max(1000),
          overrideReason: z.string().trim().max(1000).optional(),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.json(
        services.assessments.submitReviewDecision({
          organizationId: actor.orgId,
          agentId,
          reviewerId: actor.userId,
          reviewerName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/agents/:id/ai-analysis',
    aiRateLimit,
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler(async (req, res) => {
      const agentId = parseOrThrow(SafeIdSchema, req.params.id);
      const actor = actorFromReq(req);
      const analysis = await services.assessments.runAiAnalysis({
        organizationId: actor.orgId,
        agentId,
        actorId: actor.userId,
        actorName: actor.actorName,
        correlationId: actor.correlationId,
      });
      res.status(201).json(analysis);
    }),
  );

  // Credentials Vault
  router.get(
    '/api/v1/credentials',
    requireAuth,
    asyncHandler((req, res) => {
      const q = req.query as Record<string, unknown>;
      const { page, pageSize } = parsePagination(q);
      res.json(
        services.credentials.list(req.auth!.organizationId, {
          status: typeof q.status === 'string' ? q.status : undefined,
          search: typeof q.search === 'string' ? q.search : undefined,
          agentId: typeof q.agentId === 'string' ? q.agentId : undefined,
          page,
          pageSize,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/credentials',
    requireAuth,
    requireRole(...REVIEWER_ROLES),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          agentId: SafeIdSchema,
          verificationLevel: z.enum(['standard', 'restricted', 'enhanced']).default('standard'),
          ttlDays: z.number().int().min(1).max(730).optional(),
          overrideReason: z.string().trim().max(500).optional(),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      const cred = services.credentials.issueCredential({
        organizationId: actor.orgId,
        agentId: body.agentId,
        issuerUserId: actor.userId,
        issuerUserName: actor.actorName,
        verificationLevel: body.verificationLevel,
        ttlDays: body.ttlDays,
        overrideReason: body.overrideReason,
        correlationId: actor.correlationId,
      });
      res.status(201).json(cred);
    }),
  );

  router.get(
    '/api/v1/credentials/:id',
    requireAuth,
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      res.json(services.credentials.getById(id, req.auth!.organizationId));
    }),
  );

  router.post(
    '/api/v1/credentials/:id/revoke',
    requireAuth,
    requireRole(...REVIEWER_ROLES),
    asyncHandler((req, res) => {
      const id = parseOrThrow(SafeIdSchema, req.params.id);
      const body = parseOrThrow(
        z.object({ reason: z.string().trim().min(5).max(500) }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.json(
        services.credentials.revokeCredential({
          organizationId: actor.orgId,
          credentialId: id,
          actorId: actor.userId,
          actorName: actor.actorName,
          reason: body.reason,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  // Monitoring
  router.get(
    '/api/v1/monitoring/events',
    requireAuth,
    asyncHandler((req, res) => {
      const q = req.query as Record<string, unknown>;
      const { page, pageSize } = parsePagination(q);
      res.json(
        services.monitoring.listEvents(req.auth!.organizationId, {
          severity: typeof q.severity === 'string' ? q.severity : undefined,
          acknowledged: typeof q.acknowledged === 'string' ? q.acknowledged : undefined,
          agentId: typeof q.agentId === 'string' ? q.agentId : undefined,
          page,
          pageSize,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/monitoring/events/:eventId/acknowledge',
    requireAuth,
    requireRole(...WRITER_ROLES),
    asyncHandler((req, res) => {
      const eventId = parseOrThrow(SafeIdSchema, req.params.eventId);
      const actor = actorFromReq(req);
      res.json(
        services.monitoring.acknowledgeEvent({
          organizationId: actor.orgId,
          eventId,
          actorId: actor.userId,
          actorName: actor.actorName,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  // Audit Center
  router.get(
    '/api/v1/audit/events',
    requireAuth,
    asyncHandler((req, res) => {
      const q = req.query as Record<string, unknown>;
      const { page, pageSize } = parsePagination(q);
      res.json(
        services.audit.list(req.auth!.organizationId, {
          search: typeof q.search === 'string' ? q.search : undefined,
          agentId: typeof q.agentId === 'string' ? q.agentId : undefined,
          page,
          pageSize,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/audit/verify',
    requireAuth,
    asyncHandler((req, res) => {
      res.json(services.audit.verifyChain(req.auth!.organizationId));
    }),
  );

  // Developer Portal (API keys & Webhooks)
  router.get(
    '/api/v1/developer/api-keys',
    requireAuth,
    asyncHandler((req, res) => {
      res.json({ items: services.developers.listApiKeys(req.auth!.organizationId) });
    }),
  );

  router.post(
    '/api/v1/developer/api-keys',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const body = parseOrThrow(
        z.object({
          name: z.string().trim().min(2).max(100),
          scopes: z.array(z.string().trim().min(1).max(60)).min(1).max(10),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      res.status(201).json(
        services.developers.createApiKey({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          ...body,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/developer/api-keys/:keyId/revoke',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const keyId = parseOrThrow(SafeIdSchema, req.params.keyId);
      const actor = actorFromReq(req);
      res.json(
        services.developers.revokeApiKey({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          keyId,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.get(
    '/api/v1/developer/webhooks',
    requireAuth,
    asyncHandler((req, res) => {
      res.json({
        items: services.developers.listWebhooks(req.auth!.organizationId),
        deliveries: services.developers.listDeliveries(req.auth!.organizationId),
      });
    }),
  );

  router.post(
    '/api/v1/developer/webhooks',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler(async (req, res) => {
      const body = parseOrThrow(
        z.object({
          name: z.string().trim().min(2).max(100),
          url: z.string().trim().url().max(300),
          events: z.array(z.string().trim().min(1).max(60)).min(1).max(10),
        }),
        req.body,
      );
      const actor = actorFromReq(req);
      const webhook = await services.developers.createWebhook({
        organizationId: actor.orgId,
        actorId: actor.userId,
        actorName: actor.actorName,
        ...body,
        correlationId: actor.correlationId,
      });
      res.status(201).json(webhook);
    }),
  );

  router.patch(
    '/api/v1/developer/webhooks/:webhookId',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const webhookId = parseOrThrow(SafeIdSchema, req.params.webhookId);
      const body = parseOrThrow(z.object({ active: z.boolean() }), req.body);
      const actor = actorFromReq(req);
      res.json(
        services.developers.toggleWebhook({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          webhookId,
          active: body.active,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.delete(
    '/api/v1/developer/webhooks/:webhookId',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const webhookId = parseOrThrow(SafeIdSchema, req.params.webhookId);
      const actor = actorFromReq(req);
      res.json(
        services.developers.deleteWebhook({
          organizationId: actor.orgId,
          actorId: actor.userId,
          actorName: actor.actorName,
          webhookId,
          correlationId: actor.correlationId,
        }),
      );
    }),
  );

  router.post(
    '/api/v1/developer/webhooks/:webhookId/ping',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler(async (req, res) => {
      const webhookId = parseOrThrow(SafeIdSchema, req.params.webhookId);
      const delivery = await services.developers.sendTestPing({
        organizationId: req.auth!.organizationId,
        webhookId,
      });
      res.json(delivery);
    }),
  );

  // Signing keys metadata (public JWK metadata only; never private keys)
  router.get(
    '/api/v1/developer/keys',
    requireAuth,
    asyncHandler((_req, res) => {
      res.json(services.keys.getJwks());
    }),
  );

  router.post(
    '/api/v1/developer/keys/rotate',
    requireAuth,
    requireRole(...ADMIN_ROLES),
    asyncHandler((req, res) => {
      const actor = actorFromReq(req);
      const rotated = services.keys.rotateSigningKey();
      services.audit.append({
        organizationId: actor.orgId,
        actorId: actor.userId,
        actorName: actor.actorName,
        eventType: 'signing_key.rotated',
        previousState: 'active key retired',
        newState: `new active Ed25519 kid=${rotated.newKid}`,
        correlationId: actor.correlationId,
      });
      res.json(rotated);
    }),
  );

  // Catch-all JSON 404 for unknown API paths
  router.use('/api', (req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Endpoint not found: ${req.method} ${req.originalUrl}`,
        correlationId: req.correlationId ?? 'unknown',
      },
    });
  });

  return router;
}
