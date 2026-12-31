import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Plus, RefreshCw, Send, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useApiKeys, useSigningKeys, useWebhooks } from '../../api/hooks';
import type { ApiKeyItem, WebhookItem } from '../../api/types';
import { useAuth } from '../auth/AuthContext';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { CodeBlock } from '../../components/ui/CodeBlock';
import { TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { StatusIndicator } from '../../components/ui/StatusIndicators';
import { InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

type DevTab = 'keys' | 'reference' | 'webhooks' | 'signing';

const ERROR_CODES = [
  { code: '400', id: 'BAD_REQUEST', desc: 'Schema validation failed or malformed request body.' },
  { code: '401', id: 'UNAUTHORIZED', desc: 'Missing, invalid, or expired session cookie or API key.' },
  { code: '403', id: 'FORBIDDEN', desc: 'Caller role or API key scope lacks permission for this action.' },
  { code: '404', id: 'NOT_FOUND', desc: 'Requested resource does not exist in caller tenant.' },
  { code: '409', id: 'CONFLICT', desc: 'Duplicate unique value (e.g., email or revoked resource).' },
  { code: '422', id: 'POLICY_VIOLATION', desc: 'Operation blocked by risk threshold, override gate, or SSRF guard.' },
  { code: '429', id: 'RATE_LIMITED', desc: 'Request rate exceeded endpoint window quota.' },
  { code: '503', id: 'SERVICE_UNAVAILABLE', desc: 'Optional upstream provider (e.g. advisory AI) not configured.' },
];

const API_ENDPOINTS = [
  {
    method: 'POST',
    path: '/api/v1/integrations/verify-agent',
    scope: 'credentials:verify',
    summary: 'Perform server-side 6-point Ed25519 credential verification before granting runtime access.',
    request: `{
  "credentialId": "kya_cred_W5204WKZHN2D",
  "expectedAgentId": "kya_agt_...",
  "expectedVersion": 1
}`,
    response: `{
  "credentialId": "kya_cred_W5204WKZHN2D",
  "effectiveStatus": "active",
  "trusted": true,
  "checks": {
    "issuerAuthenticity": true,
    "signatureIntegrity": true,
    "notExpired": true,
    "notRevoked": true,
    "agentIdentifierMatches": true,
    "credentialVersionMatches": true
  },
  "failureReasons": []
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/monitoring/ingest',
    scope: 'monitoring:write',
    summary: 'Submit observed runtime manifest telemetry. Undeclared drift automatically triggers risk reassessment.',
    request: `{
  "agentId": "agent_uuid",
  "reportedVersion": "2.1.0",
  "reportedModelIdentifier": "gemini-2.5-pro",
  "reportedTools": ["crm_read", "shell_exec"]
}`,
    response: `{
  "driftDetected": true,
  "eventsCreated": 2,
  "reassessmentId": "assess_uuid"
}`,
  },
  {
    method: 'GET',
    path: '/api/v1/public/credentials/{id}',
    scope: 'public',
    summary: 'Publicly inspect a credential and execute live 6-point Ed25519 signature verification.',
    request: `// No authentication header required`,
    response: `{
  "found": true,
  "verification": {
    "trusted": true,
    "effectiveStatus": "active",
    "algorithm": "EdDSA"
  }
}`,
  },
  {
    method: 'POST',
    path: '/api/v1/audit/verify',
    scope: 'session',
    summary: 'Verify monotonic SHA-256 hash-chain integrity across all organization audit events.',
    request: `// POST with empty JSON body`,
    response: `{
  "valid": true,
  "totalEvents": 42,
  "headHash": "9e4f1a...",
  "brokenAtSeq": null
}`,
  },
];

export function DeveloperPortalPage() {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<DevTab>('keys');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  // API key form
  const [keyName, setKeyName] = useState('');
  const [keyScopes, setKeyScopes] = useState('credentials:verify,monitoring:write');
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  // Webhook form
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const [whEvents, setWhEvents] = useState('credential.issued,credential.revoked,monitoring.drift');
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);

  const keysQuery = useApiKeys();
  const webhooksQuery = useWebhooks();
  const signingQuery = useSigningKeys();

  const createKey = useMutation({
    mutationFn: () =>
      apiRequest<ApiKeyItem>('/api/v1/developer/api-keys', {
        method: 'POST',
        body: {
          name: keyName.trim(),
          scopes: keyScopes
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      setKeyName('');
      setRevealedKey(res.plaintextKey ?? null);
      setNotice({ tone: 'success', text: 'API key created. Copy the secret now — it will not be shown again.' });
      void qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to create API key.' });
    },
  });

  const revokeKey = useMutation({
    mutationFn: (keyId: string) =>
      apiRequest(`/api/v1/developer/api-keys/${keyId}/revoke`, { method: 'POST' }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'API key revoked.' });
      void qc.invalidateQueries({ queryKey: ['api-keys'] });
    },
  });

  const createWebhook = useMutation({
    mutationFn: () =>
      apiRequest<WebhookItem>('/api/v1/developer/webhooks', {
        method: 'POST',
        body: {
          name: whName.trim(),
          url: whUrl.trim(),
          events: whEvents
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      }),
    onSuccess: (res) => {
      setWhName('');
      setWhUrl('');
      setRevealedSecret(res.signingSecret ?? null);
      setNotice({ tone: 'success', text: 'Webhook endpoint registered. Store the HMAC signing secret securely.' });
      void qc.invalidateQueries({ queryKey: ['webhooks'] });
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Webhook validation failed.' });
    },
  });

  const toggleWebhook = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest(`/api/v1/developer/webhooks/${id}`, { method: 'PATCH', body: { active } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });

  const deleteWebhook = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/v1/developer/webhooks/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['webhooks'] }),
  });

  const pingWebhook = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ success: boolean; statusCode: number | null; errorMessage: string | null }>(
        `/api/v1/developer/webhooks/${id}/ping`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      setNotice({
        tone: res.success ? 'success' : 'error',
        text: res.success
          ? `Test ping delivered (HTTP ${res.statusCode}).`
          : `Test ping failed: ${res.errorMessage ?? 'endpoint unreachable'}.`,
      });
      void qc.invalidateQueries({ queryKey: ['webhooks'] });
    },
  });

  const rotateKey = useMutation({
    mutationFn: () =>
      apiRequest<{ newKid: string }>('/api/v1/developer/keys/rotate', { method: 'POST' }),
    onSuccess: (res) => {
      setNotice({ tone: 'success', text: `Rotated active Ed25519 signing key to kid ${res.newKid}.` });
      void qc.invalidateQueries({ queryKey: ['signing-keys'] });
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to rotate key.' });
    },
  });

  const apiKeys = keysQuery.data?.items ?? [];
  const webhooks = webhooksQuery.data?.items ?? [];
  const deliveries = webhooksQuery.data?.deliveries ?? [];
  const jwks = signingQuery.data?.keys ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Platform Integration"
        title="Developer Portal"
        description="Manage scoped API keys, inspect Trust API documentation and error contracts, configure HMAC webhooks, and rotate Ed25519 signing keys."
        actions={
          <div className="flex items-center gap-2">
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#14171D] border border-white/[0.11] text-[#ECEEF2] hover:bg-[#1C212B] transition-colors whitespace-nowrap"
            >
              OpenAPI 3.1
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/.well-known/jwks.json"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium bg-[#14171D] border border-white/[0.11] text-[#ECEEF2] hover:bg-[#1C212B] transition-colors whitespace-nowrap"
            >
              JWKS
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        }
      />

      <nav className="border-b border-white/[0.08] overflow-x-auto">
        <div className="flex items-center gap-1 min-w-max">
          {[
            { id: 'keys' as const, label: 'API Keys' },
            { id: 'reference' as const, label: 'API Reference' },
            { id: 'webhooks' as const, label: 'Webhooks & Deliveries' },
            { id: 'signing' as const, label: 'Signing Keys (JWKS)' },
          ].map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 py-2.5 text-[12.5px] whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#ECEEF2] text-[#ECEEF2] font-medium'
                    : 'border-transparent text-[#6C7486] hover:text-[#9BA3B4]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {tab === 'keys' && (
        <div className="space-y-5">
          {revealedKey && (
            <div className="space-y-2">
              <InlineAlert tone="warning" onDismiss={() => setRevealedKey(null)}>
                One-time secret reveal: store this API key in your secrets manager immediately. Only its hash is stored server-side.
              </InlineAlert>
              <CodeBlock label="New API Key (shown once)" code={revealedKey} />
            </div>
          )}

          {isAdmin && (
            <SectionSurface title="Create Scoped API Key">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4">
                  <label className="kya-label" htmlFor="dk-name">
                    Key Name
                  </label>
                  <input
                    id="dk-name"
                    className="kya-input"
                    placeholder="Production API Gateway"
                    value={keyName}
                    onChange={(e) => setKeyName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="kya-label" htmlFor="dk-scopes">
                    Scopes (comma-separated)
                  </label>
                  <input
                    id="dk-scopes"
                    className="kya-input font-mono"
                    value={keyScopes}
                    onChange={(e) => setKeyScopes(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    disabled={keyName.trim().length < 2}
                    loading={createKey.isPending}
                    icon={<Plus className="w-3.5 h-3.5" />}
                    onClick={() => createKey.mutate()}
                  >
                    Create
                  </Button>
                </div>
              </div>
            </SectionSurface>
          )}

          <SectionSurface title={`API Keys (${apiKeys.length})`} noPadding>
            {apiKeys.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#6C7486] flex flex-col items-center gap-2">
                <KeyRound className="w-5 h-5 text-[#4C5465]" />
                No API keys issued yet.
              </div>
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Prefix</Th>
                    <Th>Scopes</Th>
                    <Th>Last Used</Th>
                    <Th>Status</Th>
                    {isAdmin && <Th align="right">Action</Th>}
                  </tr>
                </thead>
                <tbody>
                  {apiKeys.map((k) => (
                    <tr key={k.id}>
                      <Td className="font-medium text-[#ECEEF2]">{k.name}</Td>
                      <Td className="font-mono text-xs text-[#7AA2F7]">{k.prefix}…</Td>
                      <Td className="font-mono text-[11px] text-[#9BA3B4]">
                        {k.scopes.join(', ')}
                      </Td>
                      <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums">
                        {formatDateTime(k.lastUsedAt)}
                      </Td>
                      <Td>
                        <StatusIndicator status={k.status} />
                      </Td>
                      {isAdmin && (
                        <Td align="right">
                          {k.status === 'active' && (
                            <Button variant="danger" size="xs" onClick={() => revokeKey.mutate(k.id)}>
                              Revoke
                            </Button>
                          )}
                        </Td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </SectionSurface>
        </div>
      )}

      {tab === 'reference' && (
        <div className="space-y-5">
          <SectionSurface
            title="Authentication"
            description="Integration endpoints accept scoped API keys via the X-API-Key header. Browser sessions use HttpOnly cookies with CSRF headers."
          >
            <CodeBlock
              label="cURL Example"
              code={`curl -X POST "$KYA_BASE_URL/api/v1/integrations/verify-agent" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: kya_live_xxxxxxxxxxxxxxxxx" \\
  -d '{"credentialId": "kya_cred_W5204WKZHN2D"}'`}
            />
          </SectionSurface>

          <div className="space-y-4">
            {API_ENDPOINTS.map((ep) => (
              <SectionSurface
                key={ep.path}
                title={ep.path}
                description={ep.summary}
                actions={
                  <div className="flex items-center gap-3 font-mono text-[11px]">
                    <span className="text-[#7AA2F7] font-semibold">{ep.method}</span>
                    <span className="text-[#6C7486]">{ep.scope}</span>
                  </div>
                }
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <CodeBlock label="Request Body" code={ep.request} />
                  <CodeBlock label="Response (200 OK)" code={ep.response} />
                </div>
              </SectionSurface>
            ))}
          </div>

          <SectionSurface title="Standard Error Codes" noPadding>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>HTTP</Th>
                  <Th>Code</Th>
                  <Th>Meaning</Th>
                </tr>
              </thead>
              <tbody>
                {ERROR_CODES.map((e) => (
                  <tr key={e.code}>
                    <Td className="font-mono text-xs text-[#F09A6A] tabular-nums">{e.code}</Td>
                    <Td className="font-mono text-xs text-[#ECEEF2]">{e.id}</Td>
                    <Td className="text-xs text-[#9BA3B4]">{e.desc}</Td>
                  </tr>
                ))}
              </tbody>
            </TableWrapper>
          </SectionSurface>
        </div>
      )}

      {tab === 'webhooks' && (
        <div className="space-y-5">
          {revealedSecret && (
            <div className="space-y-2">
              <InlineAlert tone="warning" onDismiss={() => setRevealedSecret(null)}>
                HMAC-SHA256 webhook signing secret (shown once). Verify every delivery using the{' '}
                <code className="font-mono text-[11px]">X-KYA-Signature</code> header.
              </InlineAlert>
              <CodeBlock label="Signing Secret" code={revealedSecret} />
            </div>
          )}

          {isAdmin && (
            <SectionSurface
              title="Register Webhook Endpoint"
              description="Protected by SSRF validation — loopback, RFC1918 private networks, and link-local destinations are blocked."
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-3">
                  <label className="kya-label" htmlFor="wh-name">
                    Name
                  </label>
                  <input
                    id="wh-name"
                    className="kya-input"
                    placeholder="SIEM Collector"
                    value={whName}
                    onChange={(e) => setWhName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="kya-label" htmlFor="wh-url">
                    HTTPS Endpoint URL
                  </label>
                  <input
                    id="wh-url"
                    className="kya-input font-mono"
                    placeholder="https://hooks.company.com/kya"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="kya-label" htmlFor="wh-events">
                    Events
                  </label>
                  <input
                    id="wh-events"
                    className="kya-input font-mono"
                    value={whEvents}
                    onChange={(e) => setWhEvents(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="w-full"
                    loading={createWebhook.isPending}
                    disabled={!whName.trim() || !whUrl.trim()}
                    onClick={() => createWebhook.mutate()}
                  >
                    Add
                  </Button>
                </div>
              </div>
            </SectionSurface>
          )}

          <SectionSurface title={`Configured Endpoints (${webhooks.length})`} noPadding>
            {webhooks.length === 0 ? (
              <div className="p-6 text-xs text-[#6C7486]">No webhooks configured.</div>
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Name</Th>
                    <Th>Destination</Th>
                    <Th>Events</Th>
                    <Th>State</Th>
                    {isAdmin && <Th align="right">Actions</Th>}
                  </tr>
                </thead>
                <tbody>
                  {webhooks.map((w) => (
                    <tr key={w.id}>
                      <Td className="font-medium text-[#ECEEF2]">{w.name}</Td>
                      <Td className="font-mono text-[11px] text-[#9BA3B4] max-w-[240px] truncate">
                        {w.url}
                      </Td>
                      <Td className="font-mono text-[11px] text-[#6C7486]">
                        {w.events.join(', ')}
                      </Td>
                      <Td>
                        <StatusIndicator
                          status={w.active ? 'active' : 'draft'}
                          label={w.active ? 'Active' : 'Paused'}
                        />
                      </Td>
                      {isAdmin && (
                        <Td align="right">
                          <div className="inline-flex items-center gap-1">
                            <Button
                              variant="ghost"
                              size="xs"
                              icon={<Send className="w-3 h-3" />}
                              onClick={() => pingWebhook.mutate(w.id)}
                            >
                              Ping
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              onClick={() => toggleWebhook.mutate({ id: w.id, active: !w.active })}
                            >
                              {w.active ? 'Pause' : 'Resume'}
                            </Button>
                            <Button
                              variant="ghost"
                              size="xs"
                              aria-label="Delete webhook"
                              onClick={() => deleteWebhook.mutate(w.id)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[#6C7486] hover:text-[#F08080]" />
                            </Button>
                          </div>
                        </Td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </SectionSurface>

          <SectionSurface title={`Recent Deliveries (${deliveries.length})`} noPadding>
            {deliveries.length === 0 ? (
              <div className="p-6 text-xs text-[#6C7486]">No webhook delivery attempts recorded yet.</div>
            ) : (
              <TableWrapper>
                <thead>
                  <tr>
                    <Th>Webhook</Th>
                    <Th>Event</Th>
                    <Th>Result</Th>
                    <Th>HTTP</Th>
                    <Th align="right">Delivered</Th>
                  </tr>
                </thead>
                <tbody>
                  {deliveries.map((d) => (
                    <tr key={d.id}>
                      <Td className="text-xs font-medium text-[#ECEEF2]">{d.webhookName}</Td>
                      <Td className="font-mono text-[11px] text-[#9BA3B4]">{d.eventType}</Td>
                      <Td>
                        <StatusIndicator
                          status={d.success ? 'verified' : 'failed'}
                          label={d.success ? 'Delivered' : d.errorMessage || 'Failed'}
                        />
                      </Td>
                      <Td className="font-mono text-xs text-[#9BA3B4] tabular-nums">
                        {d.statusCode ?? '—'}
                      </Td>
                      <Td align="right" className="font-mono text-[11px] text-[#6C7486] tabular-nums">
                        {formatDateTime(d.deliveredAt)}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrapper>
            )}
          </SectionSurface>
        </div>
      )}

      {tab === 'signing' && (
        <SectionSurface
          title="Ed25519 Signing Keyset (JWKS)"
          description="Public keys only. Private key material never leaves server memory or AES-256-GCM encrypted storage."
          actions={
            isAdmin ? (
              <Button
                variant="secondary"
                size="xs"
                loading={rotateKey.isPending}
                icon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={() => rotateKey.mutate()}
              >
                Rotate Active Key
              </Button>
            ) : undefined
          }
        >
          <CodeBlock label="/.well-known/jwks.json" code={JSON.stringify({ keys: jwks }, null, 2)} maxHeight="max-h-96" />
        </SectionSurface>
      )}
    </div>
  );
}
