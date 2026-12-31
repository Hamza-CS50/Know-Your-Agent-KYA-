import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentDetail } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { SeverityMark } from '../../../components/ui/StatusIndicators';
import { SectionSurface } from '../../../components/ui/Surface';

export function PermissionsSection({
  agent,
  onNotify,
}: {
  agent: AgentDetail;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const [resource, setResource] = useState('');
  const [category, setCategory] = useState('api');
  const [scope, setScope] = useState('read');
  const [excessive, setExcessive] = useState(false);

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
    void qc.invalidateQueries({ queryKey: ['agents'] });
  };

  const addPerm = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/agents/${agent.id}/permissions`, {
        method: 'POST',
        body: { resource: resource.trim(), category, scope, excessive },
      }),
    onSuccess: () => {
      setResource('');
      setExcessive(false);
      onNotify('success', 'Permission scope recorded and risk score refreshed.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to add permission.');
    },
  });

  const removePerm = useMutation({
    mutationFn: (permId: string) =>
      apiRequest(`/api/v1/agents/${agent.id}/permissions/${permId}`, { method: 'DELETE' }),
    onSuccess: () => {
      onNotify('success', 'Permission removed.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to remove permission.');
    },
  });

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Permission Scopes"
        description={`${agent.permissions.length} permission grant${agent.permissions.length === 1 ? '' : 's'} checked for least-privilege hygiene.`}
        noPadding
      >
        {agent.permissions.length === 0 ? (
          <div className="p-6 text-xs text-[#6C7486]">No permission scopes declared.</div>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Resource</Th>
                <Th>Category</Th>
                <Th>Scope</Th>
                <Th>Hygiene</Th>
                <Th>Recommendation</Th>
                {canWrite && <Th align="right">Action</Th>}
              </tr>
            </thead>
            <tbody>
              {agent.permissions.map((perm) => (
                <tr key={perm.id}>
                  <Td className="font-mono text-xs text-[#ECEEF2]">{perm.resource}</Td>
                  <Td className="text-xs text-[#9BA3B4] capitalize">{perm.category}</Td>
                  <Td className="font-mono text-xs text-[#7AA2F7]">{perm.scope}</Td>
                  <Td>
                    {perm.excessive ? (
                      <SeverityMark severity="high" />
                    ) : (
                      <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#5FD99D]">
                        scoped
                      </span>
                    )}
                  </Td>
                  <Td className="text-xs text-[#9BA3B4] max-w-[260px]">
                    {perm.leastPrivilegeRecommendation || 'No issues detected.'}
                  </Td>
                  {canWrite && (
                    <Td align="right">
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label={`Remove ${perm.resource}`}
                        disabled={removePerm.isPending}
                        onClick={() => removePerm.mutate(perm.id)}
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#6C7486] hover:text-[#F08080]" />
                      </Button>
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        )}
      </SectionSurface>

      {canWrite && (
        <SectionSurface title="Add Permission Scope">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
            <input
              className="kya-input font-mono sm:col-span-4"
              placeholder="e.g. billing:invoices"
              value={resource}
              onChange={(e) => setResource(e.target.value)}
            />
            <input
              className="kya-input sm:col-span-2"
              placeholder="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
            <select
              className="kya-select sm:col-span-2"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="read">read</option>
              <option value="write">write</option>
              <option value="delete">delete</option>
              <option value="execute">execute</option>
              <option value="admin">admin</option>
            </select>
            <label className="sm:col-span-2 flex items-center gap-2 text-xs text-[#9BA3B4] cursor-pointer">
              <input
                type="checkbox"
                checked={excessive}
                onChange={(e) => setExcessive(e.target.checked)}
              />
              Excessive
            </label>
            <div className="sm:col-span-2 flex justify-end">
              <Button
                variant="primary"
                size="sm"
                loading={addPerm.isPending}
                disabled={resource.trim().length < 2}
                icon={<Plus className="w-3.5 h-3.5" />}
                onClick={() => addPerm.mutate()}
              >
                Add
              </Button>
            </div>
          </div>
        </SectionSurface>
      )}
    </div>
  );
}
