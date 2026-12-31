export type Role =
  | 'owner'
  | 'admin'
  | 'security_officer'
  | 'developer'
  | 'integrator'
  | 'viewer';

export type Environment = 'development' | 'staging' | 'production';
export type DataClassification = 'public' | 'internal' | 'confidential' | 'regulated';
export type RiskClassification = 'low' | 'moderate' | 'high' | 'critical';
export type AgentStatus =
  | 'draft'
  | 'pending_verification'
  | 'under_review'
  | 'verified'
  | 'verified_with_restrictions'
  | 'rejected'
  | 'suspended'
  | 'expired'
  | 'revoked';
export type CredentialStatus = 'active' | 'suspended' | 'expired' | 'revoked';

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

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
}

export interface AuthOrg {
  id: string;
  name: string;
  domain: string;
  domainVerified: boolean;
  plan: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AgentSummary {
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
  environment: Environment;
  version: string;
  status: AgentStatus;
  identityVerified: boolean;
  configurationAssessed: boolean;
  behaviorMonitored: boolean;
  dataClassification: DataClassification;
  riskScore: number;
  riskClassification: RiskClassification;
  controls: AgentControls;
  createdAt: string;
  updatedAt: string;
}

export interface AgentCapability {
  id: string;
  name: string;
  category: string;
  description: string;
  tools: string[];
  requiredPermissions: string[];
  dataAccess: DataClassification;
  declaredRisk: RiskClassification;
  evidenceRef: string | null;
  createdAt: string;
}

export interface AgentPermission {
  id: string;
  resource: string;
  category: string;
  scope: string;
  excessive: boolean;
  leastPrivilegeRecommendation: string | null;
  createdAt: string;
}

export interface AgentVersion {
  id: string;
  version: string;
  configHash: string;
  summary: string;
  createdAt: string;
}

export interface RiskFinding {
  id: string;
  findingCode: string;
  category: string;
  severity: RiskClassification;
  title: string;
  evidenceRef: string;
  reason: string;
  impact: string;
  remediation: string;
  source: 'deterministic';
  createdAt: string;
}

export interface AiAnalysis {
  id: string;
  assessmentId: string;
  agentId: string;
  model: string;
  summary: string;
  dangerousCombinations: string[];
  recommendations: string[];
  evidenceGaps: string[];
  advisoryDecision: string;
  createdAt: string;
}

export interface CategoryScore {
  category: string;
  label: string;
  weight: number;
  rawScore: number;
  weightedContribution: number;
  rationale: string;
}

export interface RiskAssessment {
  id: string;
  agentId: string;
  agentVersion: string;
  policyVersion: string;
  scoringConfigHash: string;
  totalScore: number;
  classification: RiskClassification;
  criticalOverride: boolean;
  requiresManualReview: boolean;
  categoryScores: Record<string, CategoryScore>;
  recommendations: string[];
  findings: RiskFinding[];
  aiAnalyses: AiAnalysis[];
  decision: 'pending' | 'verified' | 'verified_with_restrictions' | 'rejected';
  reviewerNotes: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AgentDetail extends AgentSummary {
  capabilities: AgentCapability[];
  permissions: AgentPermission[];
  versions: AgentVersion[];
  assessments: RiskAssessment[];
}

export interface OwnershipChallenge {
  id: string;
  agentId: string;
  domain: string;
  method: string;
  txtHost: string;
  txtToken: string;
  status: 'pending' | 'verified' | 'failed';
  lastCheckedAt: string | null;
  lastError: string | null;
  verifiedAt: string | null;
  createdAt: string;
}

export interface EvidenceObject {
  id: string;
  agentId: string;
  originalFilename: string;
  mimeType: string;
  byteSize: number;
  sha256Hash: string;
  createdAt: string;
}

export interface CredentialRecord {
  id: string;
  agentId: string;
  kyaAgentId: string;
  agentName: string;
  agentVersion: string;
  credentialVersion: number;
  issuer: string;
  ownerLabel: string;
  verificationLevel: 'standard' | 'restricted' | 'enhanced';
  riskClassification: RiskClassification;
  riskScore: number;
  riskPolicyVersion: string;
  status: CredentialStatus;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  revocationReason: string | null;
  kid: string;
  algorithm: string;
  canonicalHash: string;
  jwsToken: string;
  payload: Record<string, unknown>;
}

export interface VerificationResult {
  credentialId: string | null;
  kyaAgentId: string | null;
  agentName: string | null;
  agentVersion: string | null;
  credentialVersion: number | null;
  issuer: string | null;
  algorithm: string | null;
  kid: string | null;
  effectiveStatus: string;
  trusted: boolean;
  checks: {
    issuerAuthenticity: boolean;
    signatureIntegrity: boolean;
    notExpired: boolean;
    notRevoked: boolean;
    agentIdentifierMatches: boolean;
    credentialVersionMatches: boolean;
  };
  failureReasons: string[];
  checkedAt: string;
  scopeNotice: string;
}

export interface PublicCredentialLookup {
  found: boolean;
  credential?: {
    id: string;
    kyaAgentId: string;
    agentName: string;
    agentVersion: string;
    credentialVersion: number;
    issuer: string;
    ownerLabel: string;
    verificationLevel: string;
    riskClassification: RiskClassification;
    riskScore: number;
    riskPolicyVersion: string;
    status: string;
    issuedAt: string;
    expiresAt: string;
    revokedAt: string | null;
    revocationReason: string | null;
    algorithm: string;
    kid: string;
    canonicalHash: string;
    jwsToken: string;
  };
  verification: VerificationResult;
}

export interface MonitoringEvent {
  id: string;
  agentId: string;
  agentName: string;
  eventType: string;
  severity: RiskClassification;
  summary: string;
  previousValue: string;
  newValue: string;
  reassessmentId: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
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

export interface DashboardData {
  kpis: {
    totalAgents: number;
    verified: number;
    pendingReview: number;
    highOrCritical: number;
    suspended: number;
    activeCredentials: number;
    openAlerts: number;
  };
  riskDistribution: Array<{ key: string; name: string; count: number }>;
  registrationTrend: Array<{ date: string; added: number; total: number }>;
  frameworks: string[];
  openFindings: Array<{
    id: string;
    findingCode: string;
    category: string;
    severity: RiskClassification;
    title: string;
    evidenceRef: string;
    agentId: string;
    agentName: string;
  }>;
  recentActivity: Array<{
    id: string;
    seq: number;
    eventType: string;
    actorName: string;
    agentId: string | null;
    agentName: string | null;
    newState: string;
    createdAt: string;
  }>;
}

export interface OrganizationDetail extends AuthOrg {
  website: string;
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

export interface ApiKeyItem {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  status: 'active' | 'revoked';
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  plaintextKey?: string;
}

export interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  signingSecret?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryItem {
  id: string;
  webhookId: string;
  webhookName: string;
  eventType: string;
  statusCode: number | null;
  success: boolean;
  errorMessage: string | null;
  deliveredAt: string;
}

export interface ReviewQueueItem {
  agentId: string;
  kyaId: string;
  name: string;
  developerName: string;
  environment: Environment;
  framework: string;
  status: AgentStatus;
  riskScore: number;
  riskClassification: RiskClassification;
  identityVerified: boolean;
  domainVerified: boolean;
  assessmentId: string | null;
  criticalOverride: boolean;
  requiresManualReview: boolean;
  policyVersion: string | null;
  decision: string;
  findingCount: number;
  updatedAt: string;
}
