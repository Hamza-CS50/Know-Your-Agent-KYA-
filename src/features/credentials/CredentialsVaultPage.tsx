import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Search } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useCredentials } from '../../api/hooks';
import type { CredentialRecord } from '../../api/types';
import { useAuth } from '../auth/AuthContext';
import { formatDateShort, formatDateTime, shortenHash } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { CodeBlock } from '../../components/ui/CodeBlock';
import { PaginationBar, TableSkeleton, TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { Drawer, Modal } from '../../components/ui/Overlay';
import { StatusIndicator } from '../../components/ui/StatusIndicators';
import { EmptyState, InlineAlert, KeyValueGrid, PageHeader, SectionSurface } from '../../components/ui/Surface';

export function CredentialsVaultPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const { isReviewer } = useAuth();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<CredentialRecord | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CredentialRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const query = useCredentials({
    search: search.trim() || undefined,
    status,
    page,
    pageSize: 12,
  });

  const revoke = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest(`/api/v1/credentials/${id}/revoke`, {
        method: 'POST',
        body: { reason },
      }),
    onSuccess: () => {
      setRevokeTarget(null);
      setRevokeReason('');
      setSelected(null);
      setNotice({ tone: 'success', text: 'Credential revoked permanently.' });
      void qc.invalidateQueries({ queryKey: ['credentials'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to revoke credential.',
      });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Cryptographic Vault"
        title="Credentials"
        description="Ed25519 JWS verifiable credentials issued to authorized AI agents, with issuer metadata, expiration tracking, and permanent revocation controls."
        actions={
          <Button variant="secondary" size="sm" onClick={() => onNavigate('/verify')}>
            Open Public Verifier
          </Button>
        }
      />

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-[#6C7486] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            className="kya-input pl-8"
            placeholder="Search credential ID, agent name, or KYA ID…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          aria-label="Filter by credential state"
          className="kya-select"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All states</option>
          <option value="active">Active</option>
          <option value="expired">Expired</option>
          <option value="revoked">Revoked</option>
        </select>
      </div>

      <SectionSurface noPadding>
        {query.isLoading ? (
          <TableSkeleton rows={6} columns={7} />
        ) : (query.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<KeyRound className="w-5 h-5" />}
            title="No credentials found"
            description="Issue Ed25519 credentials from any verified agent profile under its Credentials section."
          />
        ) : (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Credential ID</Th>
                  <Th>Issuer</Th>
                  <Th>Agent</Th>
                  <Th>Issued</Th>
                  <Th>Expiration</Th>
                  <Th>Verification</Th>
                  <Th>Revocation</Th>
                </tr>
              </thead>
              <tbody>
                {query.data!.items.map((cred) => {
                  const isExpired = cred.status === 'expired' || new Date(cred.expiresAt).getTime() <= Date.now();
                  const isRevoked = cred.status === 'revoked';
                  return (
                    <tr
                      key={cred.id}
                      onClick={() => setSelected(cred)}
                      className="hover:bg-white/[0.025] transition-colors cursor-pointer"
                    >
                      <Td className="font-mono text-xs text-[#ECEEF2] whitespace-nowrap">
                        {cred.id}
                      </Td>
                      <Td className="font-mono text-[11px] text-[#9BA3B4] max-w-[160px] truncate">
                        {cred.issuer}
                      </Td>
                      <Td className="max-w-[200px]">
                        <div className="text-xs font-medium text-[#ECEEF2] truncate">{cred.agentName}</div>
                        <div className="font-mono text-[10.5px] text-[#6C7486] truncate">
                          {cred.kyaAgentId}
                        </div>
                      </Td>
                      <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                        {formatDateShort(cred.issuedAt)}
                      </Td>
                      <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                        {formatDateShort(cred.expiresAt)}
                      </Td>
                      <Td>
                        <StatusIndicator
                          status={isExpired && !isRevoked ? 'expired' : isRevoked ? 'failed' : 'active'}
                          label={isExpired && !isRevoked ? 'Expired' : isRevoked ? 'Invalidated' : 'Valid'}
                        />
                      </Td>
                      <Td>
                        {isRevoked ? (
                          <span className="text-xs text-[#F08080]" title={cred.revocationReason ?? undefined}>
                            Revoked {formatDateShort(cred.revokedAt)}
                          </span>
                        ) : (
                          <span className="text-xs text-[#6C7486]">Not revoked</span>
                        )}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </TableWrapper>
            <PaginationBar
              total={query.data!.total}
              page={query.data!.page}
              pageSize={query.data!.pageSize}
              onPageChange={setPage}
            />
          </>
        )}
      </SectionSurface>

      <Drawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.id ?? ''}
        subtitle={selected ? `${selected.algorithm} · kid ${selected.kid}` : undefined}
      >
        {selected && (
          <>
            <KeyValueGrid
              columns={2}
              items={[
                { label: 'Credential Status', value: <StatusIndicator status={selected.status} /> },
                { label: 'Verification Level', value: <span className="capitalize">{selected.verificationLevel}</span> },
                { label: 'Issuer', value: selected.issuer, mono: true },
                { label: 'Agent Identifier', value: selected.kyaAgentId, mono: true },
                { label: 'Issued At', value: formatDateTime(selected.issuedAt), mono: true },
                { label: 'Expires At', value: formatDateTime(selected.expiresAt), mono: true },
                { label: 'Canonical Hash', value: shortenHash(selected.canonicalHash, 14, 8), mono: true },
                { label: 'Credential Version', value: `v${selected.credentialVersion}`, mono: true },
              ]}
            />
            {selected.revocationReason && (
              <InlineAlert tone="error">
                Revoked on {formatDateTime(selected.revokedAt)}: {selected.revocationReason}
              </InlineAlert>
            )}
            <CodeBlock label="Signed Ed25519 JWS Compact Token" code={selected.jwsToken} />
            <CodeBlock label="Credential Payload" code={JSON.stringify(selected.payload, null, 2)} />
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/[0.08]">
              <Button
                variant="secondary"
                size="sm"
                icon={<ExternalLink className="w-3.5 h-3.5" />}
                onClick={() => onNavigate(`/verify/${selected.id}`)}
              >
                Verify Publicly
              </Button>
              {isReviewer && selected.status !== 'revoked' && (
                <Button variant="danger" size="sm" onClick={() => setRevokeTarget(selected)}>
                  Revoke Credential
                </Button>
              )}
            </div>
          </>
        )}
      </Drawer>

      <Modal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title={`Revoke ${revokeTarget?.id ?? ''}?`}
        description="Permanent revocation invalidates all live 6-point verification checks immediately."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRevokeTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={revoke.isPending}
              disabled={revokeReason.trim().length < 5}
              onClick={() => {
                if (revokeTarget) revoke.mutate({ id: revokeTarget.id, reason: revokeReason.trim() });
              }}
            >
              Revoke Permanently
            </Button>
          </>
        }
      >
        <div>
          <label className="kya-label" htmlFor="vault-revoke-reason">
            Revocation Reason (min 5 chars)
          </label>
          <textarea
            id="vault-revoke-reason"
            rows={3}
            className="kya-input"
            placeholder="Reason for permanent revocation…"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
