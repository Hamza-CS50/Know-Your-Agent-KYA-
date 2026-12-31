import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildAuditEventHash,
  decryptPrivatePem,
  encryptPrivatePem,
  generateEd25519KeyPair,
  hashPassword,
  signEd25519Jws,
  verifyEd25519Jws,
  verifyPassword,
} from '../core/crypto.ts';
import { assertSafeWebhookUrl } from '../core/ssrf.ts';
import {
  RISK_POLICY_VERSION,
  SCORING_CONFIG_HASH,
  evaluateDeterministicRisk,
  type RiskEngineInput,
} from '../modules/risk/riskEngine.ts';

describe('crypto & key wrapping primitives', () => {
  it('hashes and verifies passwords with scrypt and rejects wrong password', () => {
    const hash = hashPassword('CorrectHorseBattery99!');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(verifyPassword('CorrectHorseBattery99!', hash), true);
    assert.equal(verifyPassword('WrongPassword', hash), false);
  });

  it('encrypts and decrypts Ed25519 private keys with AES-256-GCM', () => {
    const pair = generateEd25519KeyPair();
    const secret = 'test-master-encryption-secret-32-chars';
    const wrapped = encryptPrivatePem(pair.privateKeyPem, secret);
    assert.ok(wrapped.startsWith('enc:v1:'));
    assert.equal(decryptPrivatePem(wrapped, secret), pair.privateKeyPem);
    assert.throws(() => decryptPrivatePem(wrapped, 'wrong-master-encryption-secret-123'));
  });

  it('signs and verifies Ed25519 JWS envelopes and detects payload tampering', () => {
    const pair = generateEd25519KeyPair();
    const payload = {
      jti: 'kya_cred_TEST001',
      iss: 'https://kya-trust.local',
      sub: 'kya_agent_ABC123',
      credentialVersion: 1,
      iat: new Date().toISOString(),
      exp: new Date(Date.now() + 86400_000).toISOString(),
    };

    const { jws } = signEd25519Jws(pair.kid, pair.privateKeyPem, payload);
    const verified = verifyEd25519Jws(jws, (kid) => (kid === pair.kid ? pair.publicKeyPem : null));
    assert.equal(verified.valid, true);
    assert.equal(verified.payload?.jti, 'kya_cred_TEST001');

    // Tamper with payload segment
    const [h, p, s] = jws.split('.');
    const tamperedPayload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
    tamperedPayload.sub = 'kya_agent_FORGED';
    const forgedJws = `${h}.${Buffer.from(JSON.stringify(tamperedPayload)).toString('base64url')}.${s}`;
    const tamperedResult = verifyEd25519Jws(forgedJws, (kid) =>
      kid === pair.kid ? pair.publicKeyPem : null,
    );
    assert.equal(tamperedResult.valid, false);
  });

  it('produces deterministic SHA-256 audit hash that changes on mutation', () => {
    const base = {
      seq: 1,
      organizationId: 'org_1',
      id: 'aud_1',
      agentId: null,
      actorId: 'usr_1',
      actorName: 'Alice',
      eventType: 'agent.registered',
      previousState: 'none',
      newState: 'draft',
      evidenceRef: null,
      correlationId: 'req_1',
      prevHash: 'GENESIS',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const h1 = buildAuditEventHash(base);
    const h2 = buildAuditEventHash(base);
    const h3 = buildAuditEventHash({ ...base, newState: 'verified' });
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.equal(h1.length, 64);
  });
});

describe('SSRF webhook protection', () => {
  it('blocks localhost, private RFC1918, cloud metadata, and HTTP in strict mode', async () => {
    await assert.rejects(() =>
      assertSafeWebhookUrl('http://example.com/hook', { allowHttp: false, skipDnsResolution: true }),
    );
    await assert.rejects(() =>
      assertSafeWebhookUrl('https://localhost/hook', { skipDnsResolution: true }),
    );
    await assert.rejects(() =>
      assertSafeWebhookUrl('https://127.0.0.1/hook', { skipDnsResolution: true }),
    );
    await assert.rejects(() =>
      assertSafeWebhookUrl('https://169.254.169.254/latest/meta-data', { skipDnsResolution: true }),
    );
    await assert.rejects(() =>
      assertSafeWebhookUrl('https://10.0.0.5/internal', { skipDnsResolution: true }),
    );
    await assert.rejects(() =>
      assertSafeWebhookUrl('https://192.168.1.10/hook', { skipDnsResolution: true }),
    );
    const ok = await assertSafeWebhookUrl('https://hooks.example.org/kya', {
      skipDnsResolution: true,
    });
    assert.equal(ok.hostname, 'hooks.example.org');
  });
});

describe('deterministic risk engine v2.0.0', () => {
  const baseInput: RiskEngineInput = {
    agentId: 'agt_123',
    agentVersion: '1.0.0',
    environment: 'production',
    domain: 'agent.example.org',
    domainVerified: true,
    identityVerified: true,
    ownershipMethod: 'dns',
    framework: 'LangGraph',
    modelIdentifier: 'gemini-2.5-flash',
    dataClassification: 'internal',
    capabilities: [
      { id: 'c1', name: 'KB Search', category: 'web_search', tools: ['search'], dataAccess: 'internal' },
    ],
    permissions: [
      { id: 'p1', resource: 'kb:docs', category: 'read_only', scope: 'read' },
    ],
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
  };

  it('scores a well-controlled read-only agent as low risk reproducibly', () => {
    const r1 = evaluateDeterministicRisk(baseInput);
    const r2 = evaluateDeterministicRisk(baseInput);
    assert.equal(r1.policyVersion, RISK_POLICY_VERSION);
    assert.equal(r1.scoringConfigHash, SCORING_CONFIG_HASH);
    assert.equal(r1.totalScore, r2.totalScore);
    assert.equal(r1.classification, 'low');
    assert.equal(r1.criticalOverride, false);
  });

  it('triggers criticalOverride and structured findings for dangerous combos', () => {
    const risky = evaluateDeterministicRisk({
      ...baseInput,
      identityVerified: false,
      domainVerified: false,
      dataClassification: 'regulated',
      capabilities: [
        { id: 'c1', name: 'Exec', category: 'code_execution', tools: ['bash'], dataAccess: 'regulated' },
        { id: 'c2', name: 'Pay', category: 'financial_operations', tools: ['wire'], dataAccess: 'regulated' },
      ],
      permissions: [
        { id: 'p1', resource: 'iam:*', category: 'administrative', scope: 'full', excessive: true },
        { id: 'p2', resource: 'bank:*', category: 'financial_transaction', scope: 'transfer', excessive: true },
      ],
      controls: {
        ...baseInput.controls,
        sandboxedExecution: false,
        humanInTheLoop: false,
        auditLoggingEnabled: false,
        promptInjectionGuard: false,
      },
    });
    assert.equal(risky.criticalOverride, true);
    assert.equal(risky.requiresManualReview, true);
    assert.ok(risky.findings.length >= 5);
    assert.ok(risky.findings.some((f) => f.findingCode === 'KYA-PRM-001' && f.severity === 'critical'));
    assert.ok(risky.findings.every((f) => f.findingId && f.evidenceRef && f.reason && f.impact && f.remediation));
  });
});
