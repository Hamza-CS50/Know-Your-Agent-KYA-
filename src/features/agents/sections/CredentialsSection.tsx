import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, KeyRound, Plus } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import { useCredentials } from '../../../api/hooks';
import type { AgentDetail, CredentialRecord } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDateShort, formatDateTime, shortenHash } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { CodeBlock } from '../../../components/ui/CodeBlock';
import { TableSkeleton, TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { Drawer, Modal } from '../../../components/ui/Overlay';
import { StatusIndicator } from '../../../components/ui/StatusIndicators';
import { KeyValueGrid, SectionSurface } from '../../../components/ui/Surface';

export function CredentialsSection({
  agent,
  onNavigate,
  onNotify,
}: {
  agent: AgentDetail;
  onNavigate: (path: string) => void;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { isReviewer } = useAuth();
  const credsQuery = useCredentials({ agentId: agent.id, page: 1, pageSize: 25 });
  const [level, setLevel] = useState<'standard' | 'restricted' | 'enhanced'>('standard');
  const [ttlDays, setTtlDays] = useState(90);
  const [overrideReason, setOverrideReason] = useState('');
  const [selected, setSelected] = useState<CredentialRecord | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<CredentialRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['credentials'] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const issue = useMutation({
    mutationFn: () =>
      apiRequest<CredentialRecord>('/api/v1/credentials', {
        method: 'POST',
        body: {
          agentId: agent.id,
          verificationLevel: level,
          ttlDays,
          overrideReason: overrideReason.trim() || undefined,
        },
      }),
    onSuccess: (cred) => {
      setOverrideReason('');
      onNotify('success', `Issued Ed25519 credential ${cred.id}.`);
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to issue credential.');
    },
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
      onNotify('success', 'Credential revoked permanently.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to revoke credential.');
    },
  });

  const items = credsQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      {isReviewer && (
        <SectionSurface
          title="Issue Ed25519 Credential"
          description="Cryptographic credentials require a verified or restricted agent status and pass server-side policy gates."
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-3">
              <label className="kya-label" htmlFor="cred-level">
                Verification Level
              </label>
              <select
                id="cred-level"
                className="kya-select w-full"
                value={level}
                onChange={(e) => setLevel(e.target.value as typeof level)}
              >
                <option value="standard">Standard</option>
                <option value="restricted">Restricted</option>
                <option value="enhanced">Enhanced</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="kya-label" htmlFor="cred-ttl">
                TTL (days)
              </label>
              <input
                id="cred-ttl"
                type="number"
                min={1}
                max={730}
                className="kya-input font-mono tabular-nums"
                value={ttlDays}
                onChange={(e) => setTtlDays(Number(e.target.value) || 90)}
              />
            </div>
            <div className="sm:col-span-5">
              <label className="kya-label" htmlFor="cred-override">
                Override Justification (required only for critical risk)
              </label>
              <input
                id="cred-override"
                className="kya-input"
                placeholder="Optional ticket or executive sign-off reference"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <Button
                variant="primary"
                size="sm"
                loading={issue.isPending}
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => issue.mutate()}
                className="w-full"
              >
                Issue
              </Button>
            </div>
          </div>
        </SectionSurface>
      )}

      <SectionSurface title={`Issued Credentials (${items.length})`} noPadding>
        {credsQuery.isLoading ? (
          <TableSkeleton rows={3} columns={6} />
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6C7486] flex flex-col items-center gap-2">
            <KeyRound className="w-5 h-5 text-[#4C5465]" />
            No verifiable credentials issued for this agent.
          </div>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Credential ID</Th>
                <Th>Issuer</Th>
                <Th>Issued</Th>
                <Th>Expires</Th>
                <Th>State</Th>
                <Th align="right">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((cred) => (
                <tr key={cred.id} className="hover:bg-white/[0.02]">
                  <Td className="font-mono text-xs text-[#ECEEF2] whitespace-nowrap">{cred.id}</Td>
                  <Td className="font-mono text-[11px] text-[#9BA3B4] truncate max-w-[180px]">
                    {cred.issuer}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#6C7486] whitespace-nowrap tabular-nums">
                    {formatDateShort(cred.issuedAt)}
                  </Td>
                  <Td className="font-mono text-[11px] text-[#6C7486] whitespace-nowrap tabular-nums">
                    {formatDateShort(cred.expiresAt)}
                  </Td>
                  <Td>
                    <StatusIndicator status={cred.status} />
                  </Td>
                  <Td align="right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button variant="ghost" size="xs" onClick={() => setSelected(cred)}>
                        Inspect
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        icon={<ExternalLink className="w-3 h-3" />}
                        onClick={() => onNavigate(`/verify/${cred.id}`)}
                      >
                        Verify
                      </Button>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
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
                { label: 'Status', value: <StatusIndicator status={selected.status} /> },
                { label: 'Verification Level', value: <span className="capitalize">{selected.verificationLevel}</span> },
                { label: 'Issuer', value: selected.issuer, mono: true },
                { label: 'Canonical Hash', value: shortenHash(selected.canonicalHash, 12, 8), mono: true },
                { label: 'Issued', value: formatDateTime(selected.issuedAt), mono: true },
                { label: 'Expires', value: formatDateTime(selected.expiresAt), mono: true },
              ]}
            />
            {selected.revocationReason && (
              <div className="text-xs text-[#F08080] border border-[#E35656]/25 bg-[#E35656]/[0.07] rounded-md p-3">
                Revoked {formatDateTime(selected.revokedAt)}: {selected.revocationReason}
              </div>
            )}
            <CodeBlock label="Ed25519 JWS Token" code={selected.jwsToken} />
            <CodeBlock label="Signed Payload" code={JSON.stringify(selected.payload, null, 2)} />
            <div className="flex items-center justify-between pt-2 border-t border-white/[0.08]">
              <Button variant="secondary" size="sm" onClick={() => onNavigate(`/verify/${selected.id}`)}>
                Open Public Verifier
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
        description="Revocation is permanent and immediately causes public 6-point verification to fail the revocation check."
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
          <label className="kya-label" htmlFor="agent-revoke-reason">
            Revocation Reason (min 5 chars)
          </label>
          <textarea
            id="agent-revoke-reason"
            rows={3}
            className="kya-input"
            placeholder="Describe key compromise, manifest drift, or policy violation…"
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
          />
        </div>
      </Modal>
    </div>
  );
}
