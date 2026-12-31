import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Globe, RefreshCw, ShieldCheck } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentDetail, OwnershipChallenge } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { StatusIndicator } from '../../../components/ui/StatusIndicators';
import { CodeBlock } from '../../../components/ui/CodeBlock';
import { KeyValueGrid, SectionSurface } from '../../../components/ui/Surface';

export function OwnershipSection({
  agent,
  challenges,
  onNotify,
}: {
  agent: AgentDetail;
  challenges: OwnershipChallenge[];
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite, isReviewer } = useAuth();
  const [domainInput, setDomainInput] = useState(agent.domain || '');
  const [manualMethod, setManualMethod] = useState<'document' | 'admin_approval' | 'third_party'>('admin_approval');
  const [manualNotes, setManualNotes] = useState('');

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['ownership', agent.id] });
    void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
    void qc.invalidateQueries({ queryKey: ['review-queue'] });
  };

  const createChallenge = useMutation({
    mutationFn: () =>
      apiRequest<OwnershipChallenge>(`/api/v1/agents/${agent.id}/ownership/challenges`, {
        method: 'POST',
        body: { domain: domainInput.trim() },
      }),
    onSuccess: () => {
      onNotify('success', 'DNS TXT challenge generated. Publish the record and run live verification.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to generate DNS challenge.');
    },
  });

  const verifyChallenge = useMutation({
    mutationFn: (challengeId: string) =>
      apiRequest<{ status: string; lastError?: string | null }>(
        `/api/v1/ownership/challenges/${challengeId}/verify`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      if (res.status === 'verified') {
        onNotify('success', 'Domain ownership verified via live DNS TXT lookup.');
      } else {
        onNotify('error', res.lastError || 'DNS TXT token was not found yet.');
      }
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'DNS lookup failed.');
    },
  });

  const approveManual = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/agents/${agent.id}/ownership/manual-approve`, {
        method: 'POST',
        body: { method: manualMethod, notes: manualNotes.trim() },
      }),
    onSuccess: () => {
      setManualNotes('');
      onNotify('success', 'Manual ownership attestation recorded.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to record manual approval.');
    },
  });

  return (
    <div className="space-y-5">
      <SectionSurface title="Ownership Attestation Status">
        <KeyValueGrid
          columns={3}
          items={[
            { label: 'Attributed Owner', value: agent.developerName },
            { label: 'Verification Domain', value: agent.domain || 'None declared', mono: true },
            { label: 'Method', value: agent.ownershipMethod.replace(/_/g, ' ') },
            {
              label: 'Identity Verified',
              value: <StatusIndicator status={agent.identityVerified ? 'verified' : 'pending'} label={agent.identityVerified ? 'Verified' : 'Unverified'} />,
            },
            {
              label: 'Domain Verified',
              value: <StatusIndicator status={agent.domainVerified ? 'verified' : 'pending'} label={agent.domainVerified ? 'DNS Verified' : 'Unverified'} />,
            },
            { label: 'Owner Contact', value: agent.developerEmail, mono: true },
          ]}
        />
      </SectionSurface>

      <SectionSurface
        title="DNS TXT Domain Verification"
        description="Generates a cryptographic TXT token verified directly through Node DNS resolution."
      >
        <div className="space-y-4">
          {canWrite && (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                className="kya-input font-mono flex-1"
                placeholder="agents.example.com"
                value={domainInput}
                onChange={(e) => setDomainInput(e.target.value)}
              />
              <Button
                variant="primary"
                size="sm"
                loading={createChallenge.isPending}
                disabled={domainInput.trim().length < 3}
                icon={<Globe className="w-3.5 h-3.5" />}
                onClick={() => createChallenge.mutate()}
              >
                Generate Challenge
              </Button>
            </div>
          )}

          {challenges.length === 0 ? (
            <p className="text-xs text-[#6C7486]">No DNS ownership challenges created yet.</p>
          ) : (
            <div className="space-y-3 divide-y divide-white/[0.06]">
              {challenges.map((ch, idx) => (
                <div key={ch.id} className={idx > 0 ? 'pt-3 space-y-2.5' : 'space-y-2.5'}>
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0">
                      <StatusIndicator status={ch.status} />
                      <span className="font-mono text-xs text-[#ECEEF2] truncate">{ch.domain}</span>
                    </div>
                    {canWrite && ch.status !== 'verified' && (
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={verifyChallenge.isPending}
                        icon={<RefreshCw className="w-3 h-3" />}
                        onClick={() => verifyChallenge.mutate(ch.id)}
                      >
                        Run DNS Lookup
                      </Button>
                    )}
                  </div>
                  <CodeBlock
                    label={`TXT Record · ${ch.txtHost}`}
                    code={`${ch.txtHost}  IN  TXT  "${ch.txtToken}"`}
                  />
                  {ch.lastError && (
                    <p className="text-[11px] text-[#F08080]">{ch.lastError}</p>
                  )}
                  <p className="font-mono text-[10.5px] text-[#6C7486]">
                    Created {formatDateTime(ch.createdAt)}
                    {ch.lastCheckedAt ? ` · Last checked ${formatDateTime(ch.lastCheckedAt)}` : ''}
                    {ch.verifiedAt ? ` · Verified ${formatDateTime(ch.verifiedAt)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionSurface>

      {isReviewer && (
        <SectionSurface
          title="Reviewer Manual Ownership Approval"
          description="Available to Owners, Admins, and Security Officers when DNS TXT verification is not feasible."
        >
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="kya-label" htmlFor="manual-method">
                  Verification Method
                </label>
                <select
                  id="manual-method"
                  className="kya-select w-full"
                  value={manualMethod}
                  onChange={(e) => setManualMethod(e.target.value as typeof manualMethod)}
                >
                  <option value="admin_approval">Admin Approval</option>
                  <option value="document">Document Verification</option>
                  <option value="third_party">Third-Party Attestation</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="kya-label" htmlFor="manual-notes">
                  Justification Notes (min 10 chars)
                </label>
                <input
                  id="manual-notes"
                  className="kya-input"
                  placeholder="Reference ticket ID, signed attestation, or internal owner confirmation…"
                  value={manualNotes}
                  onChange={(e) => setManualNotes(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button
                variant="verify"
                size="sm"
                loading={approveManual.isPending}
                disabled={manualNotes.trim().length < 10}
                icon={<ShieldCheck className="w-3.5 h-3.5" />}
                onClick={() => approveManual.mutate()}
              >
                Approve Ownership
              </Button>
            </div>
          </div>
        </SectionSurface>
      )}
    </div>
  );
}
