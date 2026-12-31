import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useOrganization } from '../../api/hooks';
import type { Role } from '../../api/types';
import { useAuth } from '../auth/AuthContext';
import { formatDateShort, formatRoleLabel } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

const ROLES: Role[] = ['owner', 'admin', 'security_officer', 'developer', 'integrator', 'viewer'];

export function SettingsPage() {
  const qc = useQueryClient();
  const { isAdmin, refreshMe } = useAuth();
  const orgQuery = useOrganization();
  const org = orgQuery.data;

  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [autoApproveMaxRisk, setAutoApproveMaxRisk] = useState(25);
  const [manualReviewThreshold, setManualReviewThreshold] = useState(50);
  const [requireDomainProd, setRequireDomainProd] = useState(true);
  const [ttlDays, setTtlDays] = useState(90);

  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPassword, setMPassword] = useState('');
  const [mRole, setMRole] = useState<Role>('security_officer');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!org) return;
    setName(org.name);
    setDomain(org.domain);
    setAutoApproveMaxRisk(org.autoApproveMaxRisk);
    setManualReviewThreshold(org.manualReviewThreshold);
    setRequireDomainProd(org.requireDomainVerificationForProd);
    setTtlDays(org.defaultCredentialTtlDays);
  }, [org]);

  const savePolicy = useMutation({
    mutationFn: () =>
      apiRequest('/api/v1/organization/policy', {
        method: 'PATCH',
        body: {
          name: name.trim(),
          domain: domain.trim(),
          autoApproveMaxRisk,
          manualReviewThreshold,
          requireDomainVerificationForProd: requireDomainProd,
          defaultCredentialTtlDays: ttlDays,
        },
      }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Organization settings and trust policy saved.' });
      void qc.invalidateQueries({ queryKey: ['organization'] });
      void refreshMe();
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to save policy.' });
    },
  });

  const addMember = useMutation({
    mutationFn: () =>
      apiRequest('/api/v1/organization/members', {
        method: 'POST',
        body: {
          displayName: mName.trim(),
          email: mEmail.trim(),
          password: mPassword,
          role: mRole,
        },
      }),
    onSuccess: () => {
      setMName('');
      setMEmail('');
      setMPassword('');
      setNotice({ tone: 'success', text: 'Team member created and recorded in audit ledger.' });
      void qc.invalidateQueries({ queryKey: ['organization'] });
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to add member.' });
    },
  });

  const updateRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      apiRequest(`/api/v1/organization/members/${userId}`, {
        method: 'PATCH',
        body: { role },
      }),
    onSuccess: () => {
      setNotice({ tone: 'success', text: 'Member role updated.' });
      void qc.invalidateQueries({ queryKey: ['organization'] });
    },
    onError: (err) => {
      setNotice({ tone: 'error', text: err instanceof ApiError ? err.message : 'Unable to update role.' });
    },
  });

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        eyebrow="Workspace Administration"
        title="Settings"
        description="Configure tenant identity, server-enforced risk policy gates, credential lifetime defaults, and RBAC team roles."
      />

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      <SectionSurface title="Organization & Trust Policy">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="kya-label" htmlFor="org-name">
              Organization Name
            </label>
            <input
              id="org-name"
              className="kya-input"
              disabled={!isAdmin}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <label className="kya-label" htmlFor="org-domain">
              Primary Domain
            </label>
            <input
              id="org-domain"
              className="kya-input font-mono"
              disabled={!isAdmin}
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
            />
          </div>
          <div>
            <label className="kya-label" htmlFor="org-auto">
              Auto-Approve Max Risk Score (0–100)
            </label>
            <input
              id="org-auto"
              type="number"
              min={0}
              max={100}
              className="kya-input font-mono tabular-nums"
              disabled={!isAdmin}
              value={autoApproveMaxRisk}
              onChange={(e) => setAutoApproveMaxRisk(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="kya-label" htmlFor="org-manual">
              Manual Review Threshold (0–100)
            </label>
            <input
              id="org-manual"
              type="number"
              min={0}
              max={100}
              className="kya-input font-mono tabular-nums"
              disabled={!isAdmin}
              value={manualReviewThreshold}
              onChange={(e) => setManualReviewThreshold(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="kya-label" htmlFor="org-ttl">
              Default Credential TTL (days)
            </label>
            <input
              id="org-ttl"
              type="number"
              min={7}
              max={730}
              className="kya-input font-mono tabular-nums"
              disabled={!isAdmin}
              value={ttlDays}
              onChange={(e) => setTtlDays(Number(e.target.value))}
            />
          </div>
          <label className="flex items-center gap-2.5 pt-5 text-xs text-[#C9D1DE] cursor-pointer">
            <input
              type="checkbox"
              disabled={!isAdmin}
              checked={requireDomainProd}
              onChange={(e) => setRequireDomainProd(e.target.checked)}
              className="accent-[#4E82F0]"
            />
            Require verified domain for production agents
          </label>
        </div>
        {isAdmin && (
          <div className="mt-5 pt-4 border-t border-white/[0.07] flex justify-end">
            <Button variant="primary" size="sm" loading={savePolicy.isPending} onClick={() => savePolicy.mutate()}>
              Save Policy
            </Button>
          </div>
        )}
      </SectionSurface>

      <SectionSurface title={`Team Members (${org?.members.length ?? 0})`} noPadding>
        <TableWrapper>
          <thead>
            <tr>
              <Th>Member</Th>
              <Th>Email</Th>
              <Th>Role</Th>
              <Th align="right">Joined</Th>
            </tr>
          </thead>
          <tbody>
            {(org?.members ?? []).map((m) => (
              <tr key={m.id}>
                <Td className="font-medium text-[#ECEEF2]">{m.displayName}</Td>
                <Td className="font-mono text-xs text-[#9BA3B4]">{m.email}</Td>
                <Td>
                  {isAdmin && m.role !== 'owner' ? (
                    <select
                      className="kya-select text-xs"
                      value={m.role}
                      onChange={(e) =>
                        updateRole.mutate({ userId: m.id, role: e.target.value as Role })
                      }
                    >
                      {ROLES.filter((r) => r !== 'owner').map((r) => (
                        <option key={r} value={r}>
                          {formatRoleLabel(r)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-xs text-[#9BA3B4]">{formatRoleLabel(m.role)}</span>
                  )}
                </Td>
                <Td align="right" className="font-mono text-[11px] text-[#6C7486] tabular-nums">
                  {formatDateShort(m.createdAt)}
                </Td>
              </tr>
            ))}
          </tbody>
        </TableWrapper>
      </SectionSurface>

      {isAdmin && (
        <SectionSurface title="Add Team Member">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <label className="kya-label" htmlFor="tm-name">
                Display Name
              </label>
              <input
                id="tm-name"
                className="kya-input"
                value={mName}
                onChange={(e) => setMName(e.target.value)}
              />
            </div>
            <div>
              <label className="kya-label" htmlFor="tm-email">
                Email
              </label>
              <input
                id="tm-email"
                type="email"
                className="kya-input"
                value={mEmail}
                onChange={(e) => setMEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="kya-label" htmlFor="tm-pass">
                Initial Password (min 8)
              </label>
              <input
                id="tm-pass"
                type="password"
                className="kya-input"
                value={mPassword}
                onChange={(e) => setMPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="kya-label" htmlFor="tm-role">
                Role
              </label>
              <select
                id="tm-role"
                className="kya-select w-full"
                value={mRole}
                onChange={(e) => setMRole(e.target.value as Role)}
              >
                {ROLES.filter((r) => r !== 'owner').map((r) => (
                  <option key={r} value={r}>
                    {formatRoleLabel(r)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="mt-4 flex justify-end">
            <Button
              variant="primary"
              size="sm"
              loading={addMember.isPending}
              disabled={!mName.trim() || !mEmail.trim() || mPassword.length < 8}
              icon={<UserPlus className="w-3.5 h-3.5" />}
              onClick={() => addMember.mutate()}
            >
              Add Member
            </Button>
          </div>
        </SectionSurface>
      )}
    </div>
  );
}
