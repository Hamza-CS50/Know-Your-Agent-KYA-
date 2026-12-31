import { canonicalizeJson, sha256Hex } from '../../core/crypto.ts';

export const RISK_POLICY_VERSION = '2.0.0';

export type RiskCategoryKey =
  | 'identity'
  | 'permissions'
  | 'capabilities'
  | 'dataAccess'
  | 'configuration'
  | 'operationalControls'
  | 'supplyChain';

export type RiskClassification = 'low' | 'moderate' | 'high' | 'critical';

export interface RiskEngineInput {
  agentId: string;
  agentVersion: string;
  environment: 'development' | 'staging' | 'production';
  domain: string;
  domainVerified: boolean;
  identityVerified: boolean;
  ownershipMethod: 'email' | 'dns' | 'document' | 'admin_approval' | 'third_party';
  framework: string;
  modelIdentifier: string;
  dataClassification: 'public' | 'internal' | 'confidential' | 'regulated';
  capabilities: Array<{
    id: string;
    name: string;
    category: string;
    tools: string[];
    dataAccess: 'public' | 'internal' | 'confidential' | 'regulated';
  }>;
  permissions: Array<{
    id: string;
    resource: string;
    category: string;
    scope: string;
    excessive?: boolean;
  }>;
  controls: {
    mfaEnforced: boolean;
    rateLimited: boolean;
    sandboxedExecution: boolean;
    humanInTheLoop: boolean;
    runtimeTelemetryEnabled: boolean;
    signedDependencies: boolean;
    auditLoggingEnabled: boolean;
    promptInjectionGuard: boolean;
    rollbackSupported: boolean;
  };
}

export interface DeterministicFinding {
  findingId: string;
  findingCode: string;
  category: RiskCategoryKey;
  severity: RiskClassification;
  title: string;
  evidenceRef: string;
  reason: string;
  impact: string;
  remediation: string;
  source: 'deterministic';
}

export interface CategoryScore {
  category: RiskCategoryKey;
  label: string;
  weight: number;
  rawScore: number;
  weightedContribution: number;
  rationale: string;
}

export interface RiskEvaluationResult {
  policyVersion: string;
  scoringConfigHash: string;
  totalScore: number;
  classification: RiskClassification;
  criticalOverride: boolean;
  requiresManualReview: boolean;
  categoryScores: Record<RiskCategoryKey, CategoryScore>;
  findings: DeterministicFinding[];
  recommendations: string[];
}

export const RISK_WEIGHTS: Record<RiskCategoryKey, { weight: number; label: string }> = {
  identity: { weight: 0.2, label: 'Identity & Ownership' },
  permissions: { weight: 0.2, label: 'Permissions' },
  capabilities: { weight: 0.15, label: 'Capabilities' },
  dataAccess: { weight: 0.15, label: 'Data Access' },
  configuration: { weight: 0.15, label: 'Configuration' },
  operationalControls: { weight: 0.1, label: 'Operational Controls' },
  supplyChain: { weight: 0.05, label: 'Supply Chain' },
};

const CAPABILITY_SCORES: Record<string, number> = {
  memory: 15,
  web_search: 28,
  communication: 42,
  file_operations: 46,
  api_interaction: 50,
  database_access: 62,
  code_execution: 80,
  financial_operations: 90,
};

const PERMISSION_SCORES: Record<string, number> = {
  read_only: 12,
  external_api: 42,
  third_party_integration: 48,
  file_system: 54,
  read_write: 58,
  database: 66,
  financial_transaction: 88,
  administrative: 92,
};

const DATA_CLASS_SCORES: Record<RiskEngineInput['dataClassification'], number> = {
  public: 8,
  internal: 26,
  confidential: 62,
  regulated: 86,
};

export const SCORING_CONFIG_HASH = sha256Hex(
  canonicalizeJson({
    policyVersion: RISK_POLICY_VERSION,
    weights: RISK_WEIGHTS,
    capabilities: CAPABILITY_SCORES,
    permissions: PERMISSION_SCORES,
    dataClasses: DATA_CLASS_SCORES,
    thresholds: { low: 24, moderate: 49, high: 74, critical: 100 },
  }),
);

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function classifyRisk(score: number): RiskClassification {
  if (score <= 24) return 'low';
  if (score <= 49) return 'moderate';
  if (score <= 74) return 'high';
  return 'critical';
}

export function evaluateDeterministicRisk(input: RiskEngineInput): RiskEvaluationResult {
  const findings: DeterministicFinding[] = [];
  const recommendations: string[] = [];
  const mkId = (code: string) =>
    `fnd_${sha256Hex(`${RISK_POLICY_VERSION}:${input.agentId}:${input.agentVersion}:${code}`).slice(0, 12)}`;

  // 1. Identity & Ownership (20%)
  let identityRaw = 10;
  if (!input.identityVerified) {
    identityRaw += 40;
    findings.push({
      findingId: mkId('KYA-ID-001'),
      findingCode: 'KYA-ID-001',
      category: 'identity',
      severity: 'high',
      title: 'Ownership identity not yet verified',
      evidenceRef: `agent://${input.agentId}/ownership?method=${input.ownershipMethod}&verified=false`,
      reason: 'Responsible developer and organization accountability have not passed ownership verification.',
      impact: 'Unverified agents cannot be reliably traced to an accountable operator during incidents.',
      remediation: 'Complete live DNS TXT challenge verification or upload reviewable ownership evidence.',
      source: 'deterministic',
    });
  }
  if (!input.domainVerified) {
    identityRaw += 30;
    findings.push({
      findingId: mkId('KYA-ID-002'),
      findingCode: 'KYA-ID-002',
      category: 'identity',
      severity: 'moderate',
      title: 'Organization domain ownership unverified',
      evidenceRef: `dns://_kya-verify.${input.domain || 'unset'}`,
      reason: `Domain "${input.domain || 'unset'}" has no verified DNS TXT challenge record.`,
      impact: 'Third parties cannot cryptographically tie this agent to the declared organization domain.',
      remediation: 'Publish the generated _kya-verify TXT token on DNS and trigger live verification.',
      source: 'deterministic',
    });
  }
  if (input.ownershipMethod === 'email' && input.environment === 'production') {
    identityRaw += 18;
    findings.push({
      findingId: mkId('KYA-ID-003'),
      findingCode: 'KYA-ID-003',
      category: 'identity',
      severity: 'moderate',
      title: 'Weak ownership method for production environment',
      evidenceRef: `agent://${input.agentId}/ownership?env=production&method=email`,
      reason: 'Email-only ownership proof does not meet enterprise assurance requirements for production.',
      impact: 'Increases risk of impersonation or unauthorized agent registration.',
      remediation: 'Upgrade ownership verification to DNS TXT, document evidence, or third-party assurance.',
      source: 'deterministic',
    });
  }
  identityRaw = clampScore(identityRaw);

  // 2. Permissions (20%)
  const permScores = input.permissions.map((p) => PERMISSION_SCORES[p.category] ?? 40);
  const maxPerm = permScores.length > 0 ? Math.max(...permScores) : 5;
  const avgPerm = permScores.length > 0 ? permScores.reduce((a, b) => a + b, 0) / permScores.length : 5;
  let permissionsRaw = maxPerm * 0.65 + avgPerm * 0.35;
  if (input.permissions.some((p) => p.excessive)) permissionsRaw += 15;
  if (input.permissions.length > 5) permissionsRaw += 8;

  const adminPerms = input.permissions.filter((p) => p.category === 'administrative');
  if (adminPerms.length > 0) {
    findings.push({
      findingId: mkId('KYA-PRM-001'),
      findingCode: 'KYA-PRM-001',
      category: 'permissions',
      severity: 'critical',
      title: 'Administrative privilege scope declared',
      evidenceRef: `agent://${input.agentId}/permissions/${adminPerms.map((p) => p.id).join(',')}`,
      reason: `Agent requests administrative permissions (${adminPerms.map((p) => p.resource).join(', ')}).`,
      impact: 'Compromise or prompt injection can modify IAM policies, keys, or tenant-wide configuration.',
      remediation: 'Decompose privileged actions behind human-approved workflows and short-lived scoped tokens.',
      source: 'deterministic',
    });
    recommendations.push('Replace administrative grants with minimal task-scoped API credentials.');
  }

  const finPerms = input.permissions.filter((p) => p.category === 'financial_transaction');
  if (finPerms.length > 0 && !input.controls.humanInTheLoop) {
    findings.push({
      findingId: mkId('KYA-PRM-002'),
      findingCode: 'KYA-PRM-002',
      category: 'permissions',
      severity: 'critical',
      title: 'Autonomous financial transactions without human approval',
      evidenceRef: `agent://${input.agentId}/permissions/${finPerms.map((p) => p.id).join(',')}`,
      reason: 'financial_transaction permission is granted while humanInTheLoop control is disabled.',
      impact: 'Unreviewed execution can cause irreversible unauthorized transfers or billing mutations.',
      remediation: 'Enable mandatory human-in-the-loop approval gates and strict transaction caps.',
      source: 'deterministic',
    });
    recommendations.push('Enforce dual-approval workflows and hard per-transaction monetary limits.');
  }
  if (input.permissions.some((p) => p.category === 'read_write')) {
    recommendations.push('Review read_write scopes and downgrade read-only reporting paths to read_only.');
  }
  permissionsRaw = clampScore(permissionsRaw);

  // 3. Capabilities (15%)
  const capScores = input.capabilities.map((c) => CAPABILITY_SCORES[c.category] ?? 35);
  const maxCap = capScores.length > 0 ? Math.max(...capScores) : 8;
  const avgCap = capScores.length > 0 ? capScores.reduce((a, b) => a + b, 0) / capScores.length : 8;
  let capabilitiesRaw = maxCap * 0.65 + avgCap * 0.35;

  const hasCodeExec = input.capabilities.some((c) => c.category === 'code_execution');
  const hasFinancialCap = input.capabilities.some((c) => c.category === 'financial_operations');
  if (hasCodeExec && !input.controls.sandboxedExecution) {
    capabilitiesRaw += 22;
    findings.push({
      findingId: mkId('KYA-CAP-001'),
      findingCode: 'KYA-CAP-001',
      category: 'capabilities',
      severity: 'critical',
      title: 'Unsandboxed code execution capability',
      evidenceRef: `agent://${input.agentId}/controls/sandboxedExecution=false`,
      reason: 'Code execution capability is declared without sandbox isolation controls.',
      impact: 'Arbitrary code execution risks host escape, secret exfiltration, and lateral movement.',
      remediation: 'Isolate code execution in ephemeral, network-restricted sandboxes with CPU/time quotas.',
      source: 'deterministic',
    });
  }
  if (hasCodeExec && hasFinancialCap) {
    capabilitiesRaw += 12;
    findings.push({
      findingId: mkId('KYA-CAP-002'),
      findingCode: 'KYA-CAP-002',
      category: 'capabilities',
      severity: 'high',
      title: 'Dangerous capability combination: code execution and finance',
      evidenceRef: `agent://${input.agentId}/capabilities?combo=code_execution+financial_operations`,
      reason: 'A single agent holds both arbitrary code execution and financial execution capabilities.',
      impact: 'Code-execution flaws directly endanger financial operations inside the same trust boundary.',
      remediation: 'Split into separate agents with isolated credentials and independent approval policies.',
      source: 'deterministic',
    });
  }
  capabilitiesRaw = clampScore(capabilitiesRaw);

  // 4. Data Access (15%)
  let dataRaw = DATA_CLASS_SCORES[input.dataClassification];
  if (input.dataClassification === 'regulated' && !input.controls.auditLoggingEnabled) {
    dataRaw += 14;
    findings.push({
      findingId: mkId('KYA-DAT-001'),
      findingCode: 'KYA-DAT-001',
      category: 'dataAccess',
      severity: 'high',
      title: 'Regulated data access without audit logging',
      evidenceRef: `agent://${input.agentId}/controls/auditLoggingEnabled=false`,
      reason: 'Agent processes regulated data while request-level audit logging is disabled.',
      impact: 'Violates compliance traceability and prevents forensic reconstruction after breaches.',
      remediation: 'Enable immutable, request-level audit logging before granting access to regulated datasets.',
      source: 'deterministic',
    });
  }
  dataRaw = clampScore(dataRaw);

  // 5. Configuration (15%)
  let configRaw = 8;
  if (!input.controls.mfaEnforced) configRaw += 22;
  if (!input.controls.rateLimited) configRaw += 18;
  if (!input.controls.promptInjectionGuard) {
    configRaw += 24;
    findings.push({
      findingId: mkId('KYA-CFG-001'),
      findingCode: 'KYA-CFG-001',
      category: 'configuration',
      severity: input.environment === 'production' ? 'high' : 'moderate',
      title: 'Missing prompt-injection mitigation control',
      evidenceRef: `agent://${input.agentId}/controls/promptInjectionGuard=false`,
      reason: 'No prompt-injection mitigation control is declared for untrusted external inputs.',
      impact: 'Increases likelihood of indirect prompt injection hijacking declared tools and permissions.',
      remediation: 'Enforce strict schema validation, context delimiters, and tool-call allowlists.',
      source: 'deterministic',
    });
  }
  if (!input.controls.sandboxedExecution && hasCodeExec) configRaw += 20;
  if (input.environment === 'production' && !input.controls.rateLimited) {
    findings.push({
      findingId: mkId('KYA-CFG-002'),
      findingCode: 'KYA-CFG-002',
      category: 'configuration',
      severity: 'moderate',
      title: 'No rate limiting declared for production agent',
      evidenceRef: `agent://${input.agentId}/controls/rateLimited=false`,
      reason: 'Production agent lacks declared request and token quota controls.',
      impact: 'Exposes downstream services to denial-of-wallet and automated abuse.',
      remediation: 'Configure per-credential rate limits and burst throttling.',
      source: 'deterministic',
    });
  }
  configRaw = clampScore(configRaw);

  // 6. Operational Controls (10%)
  let opsRaw = 10;
  if (!input.controls.runtimeTelemetryEnabled) {
    opsRaw += 32;
    findings.push({
      findingId: mkId('KYA-OPS-001'),
      findingCode: 'KYA-OPS-001',
      category: 'operationalControls',
      severity: 'moderate',
      title: 'Runtime behavior telemetry unavailable',
      evidenceRef: `agent://${input.agentId}/controls/runtimeTelemetryEnabled=false`,
      reason: 'Telemetry reporting is not enabled, so assessment relies strictly on declared metadata.',
      impact: 'Silent runtime drift cannot be detected post-issuance.',
      remediation: 'Integrate signed telemetry events into the KYA monitoring ingestion API.',
      source: 'deterministic',
    });
  }
  if (!input.controls.auditLoggingEnabled) opsRaw += 26;
  if (!input.controls.rollbackSupported) opsRaw += 20;
  opsRaw = clampScore(opsRaw);

  // 7. Supply Chain (5%)
  let supplyRaw = 10;
  if (!input.controls.signedDependencies) {
    supplyRaw += 45;
    findings.push({
      findingId: mkId('KYA-SUP-001'),
      findingCode: 'KYA-SUP-001',
      category: 'supplyChain',
      severity: 'low',
      title: 'Unverified dependency provenance',
      evidenceRef: `agent://${input.agentId}/controls/signedDependencies=false`,
      reason: 'Tool manifests and dependencies are not declared as cryptographically signed.',
      impact: 'Upstream package tampering may introduce unexpected behavior without detection.',
      remediation: 'Pin dependency digests and sign tool manifest artifacts.',
      source: 'deterministic',
    });
  }
  if (!input.framework.trim() || !input.modelIdentifier.trim()) supplyRaw += 25;
  supplyRaw = clampScore(supplyRaw);

  const mkCat = (category: RiskCategoryKey, rawScore: number, rationale: string): CategoryScore => {
    const meta = RISK_WEIGHTS[category];
    return {
      category,
      label: meta.label,
      weight: meta.weight,
      rawScore,
      weightedContribution: Number((rawScore * meta.weight).toFixed(2)),
      rationale,
    };
  };

  const categoryScores: Record<RiskCategoryKey, CategoryScore> = {
    identity: mkCat(
      'identity',
      identityRaw,
      input.identityVerified && input.domainVerified
        ? 'Ownership and domain DNS challenge verified.'
        : 'Pending stronger ownership or domain proof.',
    ),
    permissions: mkCat(
      'permissions',
      permissionsRaw,
      `${input.permissions.length} permission grant(s) evaluated.`,
    ),
    capabilities: mkCat(
      'capabilities',
      capabilitiesRaw,
      `${input.capabilities.length} declared capability module(s) evaluated.`,
    ),
    dataAccess: mkCat(
      'dataAccess',
      dataRaw,
      `Highest declared data tier: ${input.dataClassification}.`,
    ),
    configuration: mkCat(
      'configuration',
      configRaw,
      'MFA, rate limiting, sandboxing, and prompt-injection guards evaluated.',
    ),
    operationalControls: mkCat(
      'operationalControls',
      opsRaw,
      input.controls.runtimeTelemetryEnabled
        ? 'Runtime telemetry connected.'
        : 'Assessment limited to declared metadata.',
    ),
    supplyChain: mkCat(
      'supplyChain',
      supplyRaw,
      input.controls.signedDependencies
        ? 'Signed manifests declared.'
        : 'Dependency signing not enabled.',
    ),
  };

  const totalScore = clampScore(
    Object.values(categoryScores).reduce((sum, c) => sum + c.weightedContribution, 0),
  );
  const criticalOverride = findings.some((f) => f.severity === 'critical');
  const classification = classifyRisk(totalScore);
  const requiresManualReview =
    criticalOverride || classification === 'high' || classification === 'critical';

  if (recommendations.length === 0) {
    recommendations.push('Declared permissions align with baseline least-privilege policy.');
  }

  return {
    policyVersion: RISK_POLICY_VERSION,
    scoringConfigHash: SCORING_CONFIG_HASH,
    totalScore,
    classification,
    criticalOverride,
    requiresManualReview,
    categoryScores,
    findings,
    recommendations,
  };
}
