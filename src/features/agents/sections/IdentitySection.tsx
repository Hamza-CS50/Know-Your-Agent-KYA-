import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentControls, AgentDetail } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime, shortenHash } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { Modal } from '../../../components/ui/Overlay';
import { InlineAlert, KeyValueGrid, SectionSurface } from '../../../components/ui/Surface';

const CONTROL_ROWS: Array<{ key: keyof AgentControls; label: string }> = [
  { key: 'mfaEnforced', label: 'MFA Enforced' },
  { key: 'rateLimited', label: 'Rate Limited' },
  { key: 'sandboxedExecution', label: 'Sandboxed Execution' },
  { key: 'humanInTheLoop', label: 'Human-in-the-Loop' },
  { key: 'runtimeTelemetryEnabled', label: 'Runtime Telemetry' },
  { key: 'signedDependencies', label: 'Signed Dependencies' },
  { key: 'auditLoggingEnabled', label: 'Audit Logging' },
  { key: 'promptInjectionGuard', label: 'Prompt Injection Guard' },
  { key: 'rollbackSupported', label: 'Rollback Supported' },
];

export function IdentitySection({
  agent,
  onDeleted,
  onNotify,
}: {
  agent: AgentDetail;
  onDeleted: () => void;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite, isAdmin } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const toggleControl = useMutation({
    mutationFn: (nextControls: AgentControls) =>
      apiRequest<AgentDetail>(`/api/v1/agents/${agent.id}`, {
        method: 'PATCH',
        body: { controls: nextControls, summary: 'Security control configuration updated' },
      }),
    onSuccess: () => {
      onNotify('success', 'Security controls updated and risk assessment refreshed.');
      void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to update control.');
    },
  });

  const deleteAgent = useMutation({
    mutationFn: () => apiRequest(`/api/v1/agents/${agent.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      onDeleted();
    },
    onError: (err) => {
      setConfirmDelete(false);
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to delete agent.');
    },
  });

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Identity & Runtime Metadata"
        description="Immutable agent identifier, owner attribution, and declared foundation model runtime."
        actions={
          isAdmin ? (
            <Button
              variant="danger"
              size="xs"
              icon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => setConfirmDelete(true)}
            >
              Delete Agent
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-5">
          <p className="text-[13px] text-[#C9D1DE] leading-relaxed">{agent.description}</p>
          <div className="pt-4 border-t border-white/[0.06]">
            <KeyValueGrid
              columns={3}
              items={[
                { label: 'KYA Identifier', value: agent.kyaId, mono: true },
                { label: 'Owner', value: agent.developerName },
                { label: 'Owner Email', value: agent.developerEmail, mono: true },
                { label: 'Framework', value: agent.framework },
                { label: 'Model Provider', value: agent.modelProvider },
                { label: 'Model Identifier', value: agent.modelIdentifier, mono: true },
                { label: 'Environment', value: <span className="capitalize">{agent.environment}</span> },
                { label: 'Data Classification', value: <span className="capitalize">{agent.dataClassification}</span> },
                { label: 'Active Version', value: `v${agent.version}`, mono: true },
                { label: 'Domain', value: agent.domain || 'Not specified', mono: true },
                { label: 'Registered', value: formatDateTime(agent.createdAt), mono: true },
                { label: 'Last Updated', value: formatDateTime(agent.updatedAt), mono: true },
              ]}
            />
          </div>
        </div>
      </SectionSurface>

      <SectionSurface
        title="Security Controls"
        description="Toggling any control persists a new snapshot and re-runs deterministic risk assessment."
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {CONTROL_ROWS.map((row) => {
            const enabled = agent.controls[row.key];
            return (
              <label
                key={row.key}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 border rounded-md transition-colors ${
                  enabled
                    ? 'bg-[#2FBE7A]/[0.05] border-[#2FBE7A]/20'
                    : 'bg-[#0A0B0E] border-white/[0.07]'
                } ${canWrite ? 'cursor-pointer hover:border-white/[0.18]' : 'opacity-80'}`}
              >
                <span className="text-xs text-[#ECEEF2] font-medium truncate">{row.label}</span>
                <input
                  type="checkbox"
                  checked={enabled}
                  disabled={!canWrite || toggleControl.isPending}
                  onChange={(e) => {
                    toggleControl.mutate({ ...agent.controls, [row.key]: e.target.checked });
                  }}
                  className="accent-[#2FBE7A] shrink-0"
                />
              </label>
            );
          })}
        </div>
      </SectionSurface>

      <SectionSurface
        title="Version Snapshots"
        description="Chronological manifest versions with SHA-256 configuration digests."
        noPadding
      >
        {agent.versions.length === 0 ? (
          <div className="p-6 text-xs text-[#6C7486]">No version snapshots recorded.</div>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Version</Th>
                <Th>Config SHA-256</Th>
                <Th>Summary</Th>
                <Th align="right">Recorded</Th>
              </tr>
            </thead>
            <tbody>
              {agent.versions.map((v) => (
                <tr key={v.id}>
                  <Td className="font-mono text-xs text-[#ECEEF2] whitespace-nowrap">v{v.version}</Td>
                  <Td className="font-mono text-[11px] text-[#7AA2F7] whitespace-nowrap">
                    {shortenHash(v.configHash, 14, 8)}
                  </Td>
                  <Td className="text-xs text-[#9BA3B4]">{v.summary}</Td>
                  <Td align="right" className="font-mono text-[11px] text-[#6C7486] whitespace-nowrap tabular-nums">
                    {formatDateTime(v.createdAt)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        )}
      </SectionSurface>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title={`Delete ${agent.name}?`}
        description="This permanently removes the agent record, capabilities, permissions, and snapshots from the registry."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={deleteAgent.isPending}
              onClick={() => deleteAgent.mutate()}
            >
              Confirm Delete
            </Button>
          </>
        }
      >
        <InlineAlert tone="warning">
          This action is irreversible and will be recorded in the organization audit ledger.
        </InlineAlert>
      </Modal>
    </div>
  );
}
