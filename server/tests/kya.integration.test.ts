import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createServerApp, type KyaServerInstance } from '../app.ts';

async function jsonReq(
  baseUrl: string,
  method: string,
  urlPath: string,
  opts: { body?: unknown; token?: string; apiKey?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
  if (opts.apiKey) headers['X-API-Key'] = opts.apiKey;
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  return { status: res.status, data };
}

describe('KYA modular monolith integration suite', () => {
  let instance: KyaServerInstance;
  let server: Server;
  let baseUrl = '';
  let uploadDir = '';

  let orgAToken = '';
  let orgADevToken = '';
  let orgBToken = '';
  let orgAAgentId = '';
  let orgACritAgentId = '';
  let orgACredId = '';
  let orgACredJws = '';
  let orgAApiKey = '';
  let orgAApiKeyId = '';
  let orgAReadOnlyKey = '';

  before(async () => {
    uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kya-uploads-'));
    instance = createServerApp({
      dbPath: ':memory:',
      uploadDir,
      nodeEnv: 'test',
      issuerId: 'https://kya-test.local',
      keyEncryptionSecret: 'unit-test-master-secret-32-chars!!',
      allowInsecureWebhookHttp: false,
    });
    await new Promise<void>((resolve) => {
      server = instance.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr !== 'string') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    instance.db.close();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  });

  it('registers Org A and Org B, enforces duplicate email 409, login 401, and logout revocation', async () => {
    const regA = await jsonReq(baseUrl, 'POST', '/api/v1/auth/register', {
      body: {
        email: 'owner@orga.test',
        password: 'StrongPassword1!',
        displayName: 'Org A Owner',
        organizationName: 'Org A Security',
        domain: 'orga.test',
      },
    });
    assert.equal(regA.status, 201);
    orgAToken = String(regA.data?.token);
    assert.ok(orgAToken.startsWith('kya_ses_'));

    const dup = await jsonReq(baseUrl, 'POST', '/api/v1/auth/register', {
      body: {
        email: 'owner@orga.test',
        password: 'StrongPassword1!',
        displayName: 'Dup',
        organizationName: 'Dup Org',
      },
    });
    assert.equal(dup.status, 409);

    const badLogin = await jsonReq(baseUrl, 'POST', '/api/v1/auth/login', {
      body: { email: 'owner@orga.test', password: 'WrongPassword!' },
    });
    assert.equal(badLogin.status, 401);

    const tempLogin = await jsonReq(baseUrl, 'POST', '/api/v1/auth/login', {
      body: { email: 'owner@orga.test', password: 'StrongPassword1!' },
    });
    assert.equal(tempLogin.status, 200);
    const tempToken = String(tempLogin.data?.token);

    const logoutRes = await jsonReq(baseUrl, 'POST', '/api/v1/auth/logout', { token: tempToken });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await jsonReq(baseUrl, 'GET', '/api/v1/auth/me', { token: tempToken });
    assert.equal(afterLogout.status, 401);

    const regB = await jsonReq(baseUrl, 'POST', '/api/v1/auth/register', {
      body: {
        email: 'owner@orgb.test',
        password: 'StrongPassword1!',
        displayName: 'Org B Owner',
        organizationName: 'Org B Labs',
        domain: 'orgb.test',
      },
    });
    assert.equal(regB.status, 201);
    orgBToken = String(regB.data?.token);

    // Protected route rejects unauthenticated calls
    const unauth = await jsonReq(baseUrl, 'GET', '/api/v1/agents');
    assert.equal(unauth.status, 401);
  });

  it('adds a developer member and enforces RBAC on privileged actions', async () => {
    const member = await jsonReq(baseUrl, 'POST', '/api/v1/organization/members', {
      token: orgAToken,
      body: {
        email: 'dev@orga.test',
        displayName: 'Dev User',
        password: 'DevPassword1!',
        role: 'developer',
      },
    });
    assert.equal(member.status, 201);

    const login = await jsonReq(baseUrl, 'POST', '/api/v1/auth/login', {
      body: { email: 'dev@orga.test', password: 'DevPassword1!' },
    });
    assert.equal(login.status, 200);
    orgADevToken = String(login.data?.token);

    // Developer cannot update org policy or create API keys
    const denyPolicy = await jsonReq(baseUrl, 'PATCH', '/api/v1/organization/policy', {
      token: orgADevToken,
      body: { autoApproveMaxRisk: 50 },
    });
    assert.equal(denyPolicy.status, 403);

    const denyKey = await jsonReq(baseUrl, 'POST', '/api/v1/developer/api-keys', {
      token: orgADevToken,
      body: { name: 'Unauthorized Key', scopes: ['credentials:verify'] },
    });
    assert.equal(denyKey.status, 403);
  });

  it('persists agent controls, snapshots versions, enforces tenant isolation, and handles DNS failure honestly', async () => {
    const created = await jsonReq(baseUrl, 'POST', '/api/v1/agents', {
      token: orgADevToken,
      body: {
        developerName: 'Core Team',
        developerEmail: 'core@orga.test',
        domain: 'nonexistent-kya-test.invalid',
        name: 'Triage Helper',
        description: 'Summarizes internal tickets with strict read-only permissions.',
        framework: 'LangGraph',
        modelProvider: 'Google',
        modelIdentifier: 'gemini-2.5-flash',
        environment: 'staging',
        version: '1.0.0',
        dataClassification: 'internal',
        controls: {
          mfaEnforced: true,
          rateLimited: false,
          sandboxedExecution: true,
          humanInTheLoop: false,
          runtimeTelemetryEnabled: true,
          signedDependencies: true,
          auditLoggingEnabled: true,
          promptInjectionGuard: false,
          rollbackSupported: true,
        },
        capabilities: [
          {
            name: 'Ticket Search',
            category: 'web_search',
            tools: ['ticket_lookup'],
            dataAccess: 'internal',
            declaredRisk: 'low',
          },
        ],
        permissions: [
          {
            resource: 'tickets:read',
            category: 'read_only',
            scope: 'Read tickets',
          },
        ],
      },
    });
    assert.equal(created.status, 201);
    orgAAgentId = String(created.data?.id);
    const controls = created.data?.controls as Record<string, boolean>;
    // Verify false controls are persisted accurately (bug from prior Firestore prototype!)
    assert.equal(controls.rateLimited, false);
    assert.equal(controls.humanInTheLoop, false);
    assert.equal(controls.promptInjectionGuard, false);
    assert.equal((created.data?.versions as unknown[]).length, 1);

    // Org B cannot read, update, or delete Org A agent
    const crossRead = await jsonReq(baseUrl, 'GET', `/api/v1/agents/${orgAAgentId}`, {
      token: orgBToken,
    });
    assert.equal(crossRead.status, 404);

    // Create DNS challenge and verify live DNS check fails honestly on .invalid domain
    const challenge = await jsonReq(
      baseUrl,
      'POST',
      `/api/v1/agents/${orgAAgentId}/ownership/challenges`,
      { token: orgAToken, body: { domain: 'nonexistent-kya-test.invalid' } },
    );
    assert.equal(challenge.status, 201);
    const challengeId = String(challenge.data?.id);

    const dnsVerify = await jsonReq(
      baseUrl,
      'POST',
      `/api/v1/ownership/challenges/${challengeId}/verify`,
      { token: orgAToken },
    );
    assert.equal(dnsVerify.status, 200);
    assert.equal(dnsVerify.data?.matched, false);
    assert.equal(dnsVerify.data?.status, 'failed');

    // Reject disallowed MIME type on evidence upload
    const badMime = await jsonReq(baseUrl, 'POST', `/api/v1/agents/${orgAAgentId}/evidence`, {
      token: orgAToken,
      body: {
        filename: '../../evil.exe',
        mimeType: 'application/x-msdownload',
        base64Content: Buffer.from('MZfake').toString('base64'),
      },
    });
    assert.equal(badMime.status, 400);

    // Accept valid TXT evidence and verify path traversal filename is sanitized
    const goodEvidence = await jsonReq(baseUrl, 'POST', `/api/v1/agents/${orgAAgentId}/evidence`, {
      token: orgAToken,
      body: {
        filename: '../../soc2-attestation.txt',
        mimeType: 'text/plain',
        base64Content: Buffer.from('Evidence checksum record').toString('base64'),
      },
    });
    assert.equal(goodEvidence.status, 201);
    assert.equal(goodEvidence.data?.originalFilename, 'soc2-attestation.txt');
  });

  it('enforces reproducible risk assessment and criticalOverride approval lock', async () => {
    const crit = await jsonReq(baseUrl, 'POST', '/api/v1/agents', {
      token: orgAToken,
      body: {
        developerName: 'FinOps',
        developerEmail: 'fin@orga.test',
        domain: 'fin.orga.test',
        name: 'Unrestricted Wire Bot',
        description: 'Executes arbitrary scripts and wire transfers without approval.',
        framework: 'Custom',
        modelProvider: 'OpenAI',
        modelIdentifier: 'gpt-4o',
        environment: 'production',
        version: '0.1.0',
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
          rollbackSupported: false,
        },
        capabilities: [
          { name: 'Code Exec', category: 'code_execution', tools: ['bash'], dataAccess: 'regulated' },
          { name: 'Finance', category: 'financial_operations', tools: ['wire'], dataAccess: 'regulated' },
        ],
        permissions: [
          { resource: 'iam:*', category: 'administrative', scope: 'admin', excessive: true },
        ],
      },
    });
    assert.equal(crit.status, 201);
    orgACritAgentId = String(crit.data?.id);
    const assessments = crit.data?.assessments as Array<{ id: string; criticalOverride: boolean }>;
    assert.equal(assessments[0].criticalOverride, true);

    const repro = await jsonReq(
      baseUrl,
      'POST',
      `/api/v1/assessments/${assessments[0].id}/reproduce`,
      { token: orgAToken },
    );
    assert.equal(repro.status, 200);
    assert.equal(repro.data?.reproducible, true);

    // Developer cannot submit review decision
    const devReview = await jsonReq(baseUrl, 'POST', `/api/v1/agents/${orgACritAgentId}/review`, {
      token: orgADevToken,
      body: { decision: 'verified', notes: 'Trying to approve myself' },
    });
    assert.equal(devReview.status, 403);

    // Owner cannot silently approve a critical-override agent as unrestricted "verified"
    const silentApprove = await jsonReq(
      baseUrl,
      'POST',
      `/api/v1/agents/${orgACritAgentId}/review`,
      {
        token: orgAToken,
        body: { decision: 'verified', notes: 'Attempting unrestricted approval' },
      },
    );
    assert.equal(silentApprove.status, 422);

    // Cannot issue standard credential for critical agent
    const badCred = await jsonReq(baseUrl, 'POST', '/api/v1/credentials', {
      token: orgAToken,
      body: { agentId: orgACritAgentId, verificationLevel: 'standard' },
    });
    assert.equal(badCred.status, 422);
  });

  it('issues real Ed25519 credentials, exposes JWKS, runs 6-point verification, and detects fake/tampered/revoked', async () => {
    const jwks = await jsonReq(baseUrl, 'GET', '/.well-known/jwks.json');
    assert.equal(jwks.status, 200);
    const keys = jwks.data?.keys as Array<{ kty: string; crv: string; alg: string }>;
    assert.ok(keys.length >= 1);
    assert.equal(keys[0].kty, 'OKP');
    assert.equal(keys[0].crv, 'Ed25519');

    // Developer gets 403 trying to issue credential
    const devIssue = await jsonReq(baseUrl, 'POST', '/api/v1/credentials', {
      token: orgADevToken,
      body: { agentId: orgAAgentId, verificationLevel: 'standard' },
    });
    assert.equal(devIssue.status, 403);

    const issued = await jsonReq(baseUrl, 'POST', '/api/v1/credentials', {
      token: orgAToken,
      body: { agentId: orgAAgentId, verificationLevel: 'standard', ttlDays: 90 },
    });
    assert.equal(issued.status, 201);
    orgACredId = String(issued.data?.id);
    orgACredJws = String(issued.data?.jwsToken);
    assert.equal(issued.data?.algorithm, 'EdDSA');

    // Create scoped verify API key and read-only API key
    const verifyKeyRes = await jsonReq(baseUrl, 'POST', '/api/v1/developer/api-keys', {
      token: orgAToken,
      body: { name: 'Gateway Verifier', scopes: ['credentials:verify'] },
    });
    assert.equal(verifyKeyRes.status, 201);
    orgAApiKey = String(verifyKeyRes.data?.plaintextKey);
    orgAApiKeyId = String(verifyKeyRes.data?.id);

    const roKeyRes = await jsonReq(baseUrl, 'POST', '/api/v1/developer/api-keys', {
      token: orgAToken,
      body: { name: 'ReadOnly Key', scopes: ['agents:read'] },
    });
    orgAReadOnlyKey = String(roKeyRes.data?.plaintextKey);

    // Unauthenticated verify-agent fails 401
    const noAuthVerify = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-agent', {
      body: { credentialId: orgACredId },
    });
    assert.equal(noAuthVerify.status, 401);

    // Wrong scope fails 403
    const wrongScope = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-agent', {
      apiKey: orgAReadOnlyKey,
      body: { credentialId: orgACredId },
    });
    assert.equal(wrongScope.status, 403);

    // Valid scoped key returns trusted: true with all 6 checks passing
    const validVerify = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-agent', {
      apiKey: orgAApiKey,
      body: { credentialId: orgACredId },
    });
    assert.equal(validVerify.status, 200);
    assert.equal(validVerify.data?.trusted, true);
    const checks = validVerify.data?.checks as Record<string, boolean>;
    assert.equal(Object.values(checks).every(Boolean), true);

    // Fake credential ID returns trusted: false (bug fixed!)
    const fakeVerify = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-agent', {
      apiKey: orgAApiKey,
      body: { credentialId: 'fake_nonexistent_id' },
    });
    assert.equal(fakeVerify.status, 200);
    assert.equal(fakeVerify.data?.trusted, false);

    // Tampered JWS fails signatureIntegrity
    const [h, p, s] = orgACredJws.split('.');
    const badP = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    badP.riskScore = 0;
    const tampered = `${h}.${Buffer.from(JSON.stringify(badP)).toString('base64url')}.${s}`;
    const tamperRes = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-jws', {
      body: { jwsToken: tampered },
    });
    assert.equal(tamperRes.status, 200);
    assert.equal(tamperRes.data?.trusted, false);
    assert.equal((tamperRes.data?.checks as Record<string, boolean>).signatureIntegrity, false);

    // Revoke credential and confirm public & API verification both reject it
    const revoked = await jsonReq(baseUrl, 'POST', `/api/v1/credentials/${orgACredId}/revoke`, {
      token: orgAToken,
      body: { reason: 'Security drill revocation test' },
    });
    assert.equal(revoked.status, 200);
    assert.equal(revoked.data?.status, 'revoked');

    const postRevoke = await jsonReq(baseUrl, 'GET', `/api/v1/public/credentials/${orgACredId}`);
    assert.equal(postRevoke.status, 200);
    assert.equal((postRevoke.data?.verification as Record<string, unknown>).trusted, false);
    assert.equal(
      ((postRevoke.data?.verification as Record<string, unknown>).checks as Record<string, boolean>).notRevoked,
      false,
    );

    // Revoke API key and verify subsequent call returns 401
    await jsonReq(baseUrl, 'POST', `/api/v1/developer/api-keys/${orgAApiKeyId}/revoke`, {
      token: orgAToken,
    });
    const deadKey = await jsonReq(baseUrl, 'POST', '/api/v1/integrations/verify-agent', {
      apiKey: orgAApiKey,
      body: { credentialId: orgACredId },
    });
    assert.equal(deadKey.status, 401);
  });

  it('detects monitoring drift, triggers reassessment, blocks SSRF webhooks, and verifies audit chain integrity including tamper detection', async () => {
    // Reject private SSRF webhook URL
    const ssrfWh = await jsonReq(baseUrl, 'POST', '/api/v1/developer/webhooks', {
      token: orgAToken,
      body: {
        name: 'Bad Metadata Hook',
        url: 'https://169.254.169.254/latest/meta-data',
        events: ['credential.revoked'],
      },
    });
    assert.equal(ssrfWh.status, 400);

    // Ingest manifest drift -> creates monitoring event & triggers reassessment
    const drift = await jsonReq(baseUrl, 'POST', '/api/v1/monitoring/ingest', {
      token: orgAToken,
      body: {
        agentId: orgAAgentId,
        reportedModelIdentifier: 'gemini-2.5-pro-unapproved',
        reportedTools: ['ticket_lookup', 'shell_exec'],
      },
    });
    assert.equal(drift.status, 200);
    assert.equal(drift.data?.driftDetected, true);
    assert.ok(drift.data?.reassessmentId);
    const events = drift.data?.events as Array<{ id: string }>;
    assert.equal(events.length, 2);

    const ack = await jsonReq(
      baseUrl,
      'POST',
      `/api/v1/monitoring/events/${events[0].id}/acknowledge`,
      { token: orgAToken },
    );
    assert.equal(ack.status, 200);
    assert.equal(ack.data?.acknowledged, true);

    // Audit chain is intact across all real operations
    const verifyOk = await jsonReq(baseUrl, 'POST', '/api/v1/audit/verify', { token: orgAToken });
    assert.equal(verifyOk.status, 200);
    assert.equal(verifyOk.data?.valid, true);
    assert.ok(Number(verifyOk.data?.checkedCount) >= 10);

    // Simulate direct SQL tampering and verify audit chain catches it
    instance.db.conn
      .prepare("UPDATE audit_events SET new_state = 'tampered' WHERE seq = 2")
      .run();
    const verifyBad = await jsonReq(baseUrl, 'POST', '/api/v1/audit/verify', { token: orgAToken });
    assert.equal(verifyBad.status, 200);
    assert.equal(verifyBad.data?.valid, false);
    assert.equal(verifyBad.data?.brokenAtSeq, 2);
  });
});
