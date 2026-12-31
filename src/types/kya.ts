export type UserRole = 'developer' | 'security_officer' | 'admin' | 'integrator';

export type AgentEnvironment = 'development' | 'staging' | 'production';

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

export type RiskClassification = 'low' | 'moderate' | 'high' | 'critical';

export type OwnershipMethod =
  | 'email'
  | 'dns'
  | 'document'
  | 'admin_approval'
  | 'third_party';

export type DataClassification = 'public' | 'internal' | 'confidential' | 'regulated';

export type PermissionAccessLevel =
  | 'read_only'
  | 'read_write'
  | 'external_api'
  | 'file_system'
  | 'database'
  | 'financial_transaction'
  | 'administrative'
  | 'third_party_integration';

export type CapabilityCategory =
  | 'web_search'
  | 'database_access'
  | 'file_operations'
  | 'api_interaction'
  | 'code_execution'
  | 'financial_operations'
  | 'communication'
  | 'memory';

export interface AgentCapability {
  id: string;
  name: string;
  category: CapabilityCategory;
  description: string;
  tools: string[];
  requiredPermissions: string[];
  dataAccess: DataClassification;
  declaredRisk: RiskClassification;
  evidenceRef?: string;
}

export interface AgentPermission {
  id: string;
  resource: string;
  category: PermissionAccessLevel;
  scope: string;
  leastPrivilegeRecommendation?: string;
  excessive?: boolean;
}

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

export interface AgentRecord {
  id: string;
  kyaId: string;
  ownerId: string;
  organizationName: string;
  developerName: string;
  developerEmail: string;
  domain: string;
  domainVerified: boolean;
  ownershipMethod: OwnershipMethod;
  name: string;
  description: string;
  framework: string;
  modelProvider: string;
  modelIdentifier: string;
  environment: AgentEnvironment;
  version: string;
  status: AgentStatus;
  identityVerified: boolean;
  configurationAssessed: boolean;
  behaviorMonitored: boolean;
  riskScore: number;
  riskClassification: RiskClassification;
  capabilities: AgentCapability[];
  permissions: AgentPermission[];
  dataClassification: DataClassification;
  controls: AgentControls;
  createdAt: string;
  updatedAt: string;
}

export interface AgentVersionRecord {
  id: string;
  ownerId: string;
  agentId: string;
  version: string;
  configHash: string;
  summary: string;
  createdAt: string;
}

export interface RiskFinding {
  id: string;
  severity: RiskClassification;
  category: RiskCategoryKey;
  title: string;
  description: string;
  evidence: string;
  recommendation: string;
  source: 'deterministic' | 'ai_assisted';
}

export type RiskCategoryKey =
  | 'identity'
  | 'permissions'
  | 'capabilities'
  | 'dataAccess'
  | 'configuration'
  | 'operationalControls'
  | 'supplyChain';

export interface CategoryScore {
  category: RiskCategoryKey;
  label: string;
  weight: number;
  rawScore: number;
  weightedContribution: number;
  rationale: string;
}

export interface RiskAssessmentRecord {
  id: string;
  ownerId: string;
  agentId: string;
  agentName: string;
  agentVersion: string;
  totalScore: number;
  classification: RiskClassification;
  criticalOverride: boolean;
  requiresManualReview: boolean;
  categoryScores: Record<RiskCategoryKey, CategoryScore>;
  findings: RiskFinding[];
  aiSummary?: string;
  aiRecommendations?: string[];
  aiDangerousCombinations?: string[];
  reviewerNotes?: string;
  reviewedBy?: string;
  decision: 'pending' | 'verified' | 'verified_with_restrictions' | 'rejected';
  createdAt: string;
  updatedAt: string;
}

export type CredentialStatus = 'active' | 'suspended' | 'expired' | 'revoked';

export interface CredentialRecord {
  id: string;
  ownerId: string;
  agentId: string;
  kyaAgentId: string;
  agentName: string;
  agentVersion: string;
  issuer: string;
  ownerLabel: string;
  verificationLevel: 'standard' | 'restricted' | 'enhanced';
  riskClassification: RiskClassification;
  riskScore: number;
  status: CredentialStatus;
  issuedAt: string;
  expiresAt: string;
  revokedAt?: string;
  revocationReason?: string;
  canonicalHash: string;
  signature: string;
  algorithm: string;
  createdAt: string;
  updatedAt: string;
}

export interface MonitoringEventRecord {
  id: string;
  ownerId: string;
  agentId: string;
  agentName: string;
  eventType:
    | 'version_change'
    | 'permission_change'
    | 'ownership_change'
    | 'tool_added'
    | 'model_change'
    | 'credential_expiring'
    | 'security_finding'
    | 'integration_change';
  severity: RiskClassification;
  summary: string;
  previousValue: string;
  newValue: string;
  reassessmentTriggered: boolean;
  acknowledged: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  ownerId: string;
  agentId: string;
  agentName?: string;
  actorName: string;
  eventType: string;
  previousState: string;
  newState: string;
  evidenceRef?: string;
  correlationId: string;
  prevHash: string;
  recordHash: string;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  ownerId: string;
  name: string;
  prefix: string;
  keyHash: string;
  scopes: string[];
  status: 'active' | 'revoked';
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookRecord {
  id: string;
  ownerId: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OrganizationSettings {
  id: string;
  ownerId: string;
  name: string;
  domain: string;
  website: string;
  domainVerified: boolean;
  plan: 'free' | 'developer' | 'business' | 'enterprise';
  autoApproveMaxRisk: number;
  manualReviewThreshold: number;
  requireDomainVerificationForProd: boolean;
  defaultCredentialTtlDays: number;
  members: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    avatar?: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceState {
  organization: OrganizationSettings;
  agents: AgentRecord[];
  versions: AgentVersionRecord[];
  assessments: RiskAssessmentRecord[];
  credentials: CredentialRecord[];
  monitoringEvents: MonitoringEventRecord[];
  auditLogs: AuditLogRecord[];
  apiKeys: ApiKeyRecord[];
  webhooks: WebhookRecord[];
}
