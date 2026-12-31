import { z } from 'zod';

export const RoleSchema = z.enum([
  'owner',
  'admin',
  'security_officer',
  'developer',
  'integrator',
  'viewer',
]);
export type Role = z.infer<typeof RoleSchema>;

export const EnvironmentSchema = z.enum(['development', 'staging', 'production']);
export const DataClassificationSchema = z.enum(['public', 'internal', 'confidential', 'regulated']);
export const RiskClassificationSchema = z.enum(['low', 'moderate', 'high', 'critical']);
export const OwnershipMethodSchema = z.enum([
  'email',
  'dns',
  'document',
  'admin_approval',
  'third_party',
]);
export const AgentStatusSchema = z.enum([
  'draft',
  'pending_verification',
  'under_review',
  'verified',
  'verified_with_restrictions',
  'rejected',
  'suspended',
  'expired',
  'revoked',
]);
export const CapabilityCategorySchema = z.enum([
  'web_search',
  'database_access',
  'file_operations',
  'api_interaction',
  'code_execution',
  'financial_operations',
  'communication',
  'memory',
]);
export const PermissionCategorySchema = z.enum([
  'read_only',
  'read_write',
  'external_api',
  'file_system',
  'database',
  'financial_transaction',
  'administrative',
  'third_party_integration',
]);

export const ControlsSchema = z.object({
  mfaEnforced: z.boolean(),
  rateLimited: z.boolean(),
  sandboxedExecution: z.boolean(),
  humanInTheLoop: z.boolean(),
  runtimeTelemetryEnabled: z.boolean(),
  signedDependencies: z.boolean(),
  auditLoggingEnabled: z.boolean(),
  promptInjectionGuard: z.boolean(),
  rollbackSupported: z.boolean(),
});

export const CapabilityInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: CapabilityCategorySchema,
  description: z.string().trim().max(500).default(''),
  tools: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  requiredPermissions: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  dataAccess: DataClassificationSchema.default('internal'),
  declaredRisk: RiskClassificationSchema.default('low'),
  evidenceRef: z.string().trim().max(240).optional(),
});

export const PermissionInputSchema = z.object({
  resource: z.string().trim().min(1).max(160),
  category: PermissionCategorySchema,
  scope: z.string().trim().min(1).max(300),
  excessive: z.boolean().optional(),
  leastPrivilegeRecommendation: z.string().trim().max(300).optional(),
});

export const SafeIdSchema = z
  .string()
  .trim()
  .min(3)
  .max(128)
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid identifier format');

export function parsePagination(query: Record<string, unknown>): {
  page: number;
  pageSize: number;
  offset: number;
} {
  const rawPage = Number(query.page ?? 1);
  const rawSize = Number(query.pageSize ?? query.limit ?? 20);
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawSize) && rawSize >= 1 ? Math.min(100, Math.floor(rawSize)) : 20;
  return { page, pageSize, offset: (page - 1) * pageSize };
}
