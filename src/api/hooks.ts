import { useQuery } from '@tanstack/react-query';
import { apiRequest, buildQuery } from './client';
import type {
  AgentDetail,
  AgentSummary,
  ApiKeyItem,
  AuditEvent,
  CredentialRecord,
  DashboardData,
  EvidenceObject,
  MonitoringEvent,
  OrganizationDetail,
  OwnershipChallenge,
  Paginated,
  ReviewQueueItem,
  WebhookDeliveryItem,
  WebhookItem,
} from './types';

export function usePublicStats() {
  return useQuery({
    queryKey: ['public-stats'],
    queryFn: () =>
      apiRequest<{ registeredAgents: number; activeCredentials: number; auditEvents: number }>(
        '/api/v1/public/stats',
      ),
    staleTime: 30_000,
  });
}

export function useDashboard(filters: {
  status?: string;
  risk?: string;
  environment?: string;
  framework?: string;
}) {
  return useQuery({
    queryKey: ['dashboard', filters],
    queryFn: () => apiRequest<DashboardData>(`/api/v1/dashboard${buildQuery(filters)}`),
  });
}

export function useAgents(params: {
  search?: string;
  status?: string;
  risk?: string;
  environment?: string;
  framework?: string;
  sortBy?: string;
  sortDir?: 'asc' | 'desc';
  page: number;
  pageSize: number;
}) {
  return useQuery({
    queryKey: ['agents', params],
    queryFn: () => apiRequest<Paginated<AgentSummary>>(`/api/v1/agents${buildQuery(params)}`),
  });
}

export function useAgent(agentId: string | null) {
  return useQuery({
    queryKey: ['agent', agentId],
    enabled: Boolean(agentId),
    queryFn: () => apiRequest<AgentDetail>(`/api/v1/agents/${agentId}`),
  });
}

export function useAgentOwnership(agentId: string | null) {
  return useQuery({
    queryKey: ['ownership', agentId],
    enabled: Boolean(agentId),
    queryFn: () =>
      apiRequest<{ challenges: OwnershipChallenge[]; evidence: EvidenceObject[] }>(
        `/api/v1/agents/${agentId}/ownership`,
      ),
  });
}

export function useReviewQueue() {
  return useQuery({
    queryKey: ['review-queue'],
    queryFn: () => apiRequest<{ items: ReviewQueueItem[] }>('/api/v1/reviews/queue'),
  });
}

export function useCredentials(params: {
  status?: string;
  search?: string;
  agentId?: string;
  page: number;
  pageSize: number;
}) {
  return useQuery({
    queryKey: ['credentials', params],
    queryFn: () =>
      apiRequest<Paginated<CredentialRecord>>(`/api/v1/credentials${buildQuery(params)}`),
  });
}

export function useMonitoringEvents(params: {
  severity?: string;
  acknowledged?: string;
  agentId?: string;
  page: number;
  pageSize: number;
}) {
  return useQuery({
    queryKey: ['monitoring', params],
    queryFn: () =>
      apiRequest<Paginated<MonitoringEvent>>(`/api/v1/monitoring/events${buildQuery(params)}`),
  });
}

export function useAuditEvents(params: {
  search?: string;
  agentId?: string;
  page: number;
  pageSize: number;
}) {
  return useQuery({
    queryKey: ['audit', params],
    queryFn: () =>
      apiRequest<Paginated<AuditEvent>>(`/api/v1/audit/events${buildQuery(params)}`),
  });
}

export function useOrganization() {
  return useQuery({
    queryKey: ['organization'],
    queryFn: () => apiRequest<OrganizationDetail>('/api/v1/organization'),
  });
}

export function useApiKeys() {
  return useQuery({
    queryKey: ['api-keys'],
    queryFn: () => apiRequest<{ items: ApiKeyItem[] }>('/api/v1/developer/api-keys'),
  });
}

export function useWebhooks() {
  return useQuery({
    queryKey: ['webhooks'],
    queryFn: () =>
      apiRequest<{ items: WebhookItem[]; deliveries: WebhookDeliveryItem[] }>(
        '/api/v1/developer/webhooks',
      ),
  });
}

export function useSigningKeys() {
  return useQuery({
    queryKey: ['signing-keys'],
    queryFn: () =>
      apiRequest<{ keys: Array<Record<string, unknown>> }>('/api/v1/developer/keys'),
  });
}
