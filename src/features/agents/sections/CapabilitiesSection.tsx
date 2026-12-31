import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentDetail, DataClassification, RiskClassification } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { RiskIndicator } from '../../../components/ui/StatusIndicators';
import { SectionSurface } from '../../../components/ui/Surface';

export function CapabilitiesSection({
  agent,
  onNotify,
}: {
  agent: AgentDetail;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const [name, setName] = useState('');
  const [category, setCategory] = useState('workflow');
  const [description, setDescription] = useState('');
  const [tools, setTools] = useState('');
  const [dataAccess, setDataAccess] = useState<DataClassification>('internal');
  const [declaredRisk, setDeclaredRisk] = useState<RiskClassification>('low');

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
    void qc.invalidateQueries({ queryKey: ['agents'] });
  };

  const addCap = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/agents/${agent.id}/capabilities`, {
        method: 'POST',
        body: {
          name: name.trim(),
          category,
          description: description.trim() || name.trim(),
          tools: tools
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
          requiredPermissions: [],
          dataAccess,
          declaredRisk,
        },
      }),
    onSuccess: () => {
      setName('');
      setDescription('');
      setTools('');
      onNotify('success', 'Capability added and risk score recalculated.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to add capability.');
    },
  });

  const removeCap = useMutation({
    mutationFn: (capId: string) =>
      apiRequest(`/api/v1/agents/${agent.id}/capabilities/${capId}`, { method: 'DELETE' }),
    onSuccess: () => {
      onNotify('success', 'Capability removed.');
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to remove capability.');
    },
  });

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Declared Capabilities"
        description={`${agent.capabilities.length} declared capability definition${agent.capabilities.length === 1 ? '' : 's'} evaluated by the risk engine.`}
        noPadding
      >
        {agent.capabilities.length === 0 ? (
          <div className="p-6 text-xs text-[#6C7486]">No capabilities declared for this agent.</div>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Capability</Th>
                <Th>Tools</Th>
                <Th>Data Access</Th>
                <Th>Declared Risk</Th>
                {canWrite && <Th align="right">Action</Th>}
              </tr>
            </thead>
            <tbody>
              {agent.capabilities.map((cap) => (
                <tr key={cap.id}>
                  <Td className="max-w-[300px]">
                    <div className="font-medium text-[#ECEEF2]">{cap.name}</div>
                    <div className="text-xs text-[#6C7486] line-clamp-2">{cap.description}</div>
                  </Td>
                  <Td className="font-mono text-[11px] text-[#9BA3B4]">
                    {cap.tools.length > 0 ? cap.tools.join(', ') : '—'}
                  </Td>
                  <Td className="text-xs text-[#9BA3B4] capitalize whitespace-nowrap">
                    {cap.dataAccess}
                  </Td>
                  <Td>
                    <RiskIndicator classification={cap.declaredRisk} />
                  </Td>
                  {canWrite && (
                    <Td align="right">
                      <Button
                        variant="ghost"
                        size="xs"
                        aria-label={`Remove ${cap.name}`}
                        disabled={removeCap.isPending}
                        onClick={() => removeCap.mutate(cap.id)}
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
        <SectionSurface title="Add Capability">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              className="kya-input"
              placeholder="Capability name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className="kya-input font-mono"
              placeholder="Tools (comma-separated)"
              value={tools}
              onChange={(e) => setTools(e.target.value)}
            />
            <select
              className="kya-select"
              value={dataAccess}
              onChange={(e) => setDataAccess(e.target.value as DataClassification)}
            >
              <option value="public">Public data</option>
              <option value="internal">Internal data</option>
              <option value="confidential">Confidential data</option>
              <option value="regulated">Regulated data</option>
            </select>
            <select
              className="kya-select"
              value={declaredRisk}
              onChange={(e) => setDeclaredRisk(e.target.value as RiskClassification)}
            >
              <option value="low">Low risk</option>
              <option value="moderate">Moderate risk</option>
              <option value="high">High risk</option>
              <option value="critical">Critical risk</option>
            </select>
            <input
              className="kya-input sm:col-span-2 lg:col-span-3"
              placeholder="Brief description of what this capability executes"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <select
              className="kya-select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="workflow">workflow</option>
              <option value="data">data</option>
              <option value="code">code</option>
              <option value="communication">communication</option>
              <option value="financial">financial</option>
            </select>
          </div>
          <div className="mt-3 flex justify-end">
            <Button
              variant="primary"
              size="sm"
              loading={addCap.isPending}
              disabled={name.trim().length < 2}
              icon={<Plus className="w-3.5 h-3.5" />}
              onClick={() => addCap.mutate()}
            >
              Add Capability
            </Button>
          </div>
        </SectionSurface>
      )}
    </div>
  );
}
