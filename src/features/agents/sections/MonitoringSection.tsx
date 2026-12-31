import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Radio } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import { useMonitoringEvents } from '../../../api/hooks';
import type { AgentDetail } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { TableSkeleton, TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { SeverityMark } from '../../../components/ui/StatusIndicators';
import { SectionSurface } from '../../../components/ui/Surface';

export function MonitoringSection({
  agent,
  onNotify,
}: {
  agent: AgentDetail;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const eventsQuery = useMonitoringEvents({ agentId: agent.id, page: 1, pageSize: 20 });

  const [reportedVersion, setReportedVersion] = useState(agent.version);
  const [reportedModel, setReportedModel] = useState(agent.modelIdentifier);
  const [reportedTools, setReportedTools] = useState('');

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['monitoring'] });
    void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
    void qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const ingest = useMutation({
    mutationFn: () =>
      apiRequest<{ driftDetected: boolean; eventsCreated: number }>('/api/v1/monitoring/ingest', {
        method: 'POST',
        body: {
          agentId: agent.id,
          reportedVersion: reportedVersion.trim() || undefined,
          reportedModelIdentifier: reportedModel.trim() || undefined,
          reportedTools: reportedTools
            ? reportedTools
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean)
            : undefined,
        },
      }),
    onSuccess: (res) => {
      onNotify(
        'success',
        res.driftDetected
          ? `Manifest drift detected (${res.eventsCreated} event${res.eventsCreated === 1 ? '' : 's'}) and automatic reassessment triggered.`
          : 'Reported manifest matches registered baseline with zero drift.',
      );
      invalidate();
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to ingest telemetry.');
    },
  });

  const ack = useMutation({
    mutationFn: (eventId: string) =>
      apiRequest(`/api/v1/monitoring/events/${eventId}/acknowledge`, { method: 'POST' }),
    onSuccess: () => {
      onNotify('success', 'Monitoring event acknowledged.');
      invalidate();
    },
  });

  const items = eventsQuery.data?.items ?? [];

  return (
    <div className="space-y-5">
      {canWrite && (
        <SectionSurface
          title="Ingest Runtime Manifest Telemetry"
          description="Submit observed runtime metadata to check for undeclared version, model, or tool drift."
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="kya-label" htmlFor="mon-version">
                Version
              </label>
              <input
                id="mon-version"
                className="kya-input font-mono"
                value={reportedVersion}
                onChange={(e) => setReportedVersion(e.target.value)}
              />
            </div>
            <div className="sm:col-span-4">
              <label className="kya-label" htmlFor="mon-model">
                Model Identifier
              </label>
              <input
                id="mon-model"
                className="kya-input font-mono"
                value={reportedModel}
                onChange={(e) => setReportedModel(e.target.value)}
              />
            </div>
            <div className="sm:col-span-4">
              <label className="kya-label" htmlFor="mon-tools">
                Observed Tools (comma-separated)
              </label>
              <input
                id="mon-tools"
                className="kya-input font-mono"
                placeholder="e.g. shell_exec, sql_read"
                value={reportedTools}
                onChange={(e) => setReportedTools(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                loading={ingest.isPending}
                icon={<Radio className="w-3.5 h-3.5" />}
                onClick={() => ingest.mutate()}
              >
                Ingest
              </Button>
            </div>
          </div>
        </SectionSurface>
      )}

      <SectionSurface title={`Monitoring Events (${items.length})`} noPadding>
        {eventsQuery.isLoading ? (
          <TableSkeleton rows={3} columns={5} />
        ) : items.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6C7486]">
            No drift or monitoring events recorded for this agent.
          </div>
        ) : (
          <TableWrapper>
            <thead>
              <tr>
                <Th>Severity</Th>
                <Th>Type</Th>
                <Th>Summary</Th>
                <Th>Recorded</Th>
                <Th align="right">Status</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((ev) => (
                <tr key={ev.id}>
                  <Td>
                    <SeverityMark severity={ev.severity} />
                  </Td>
                  <Td className="font-mono text-[11px] text-[#9BA3B4] whitespace-nowrap">
                    {ev.eventType}
                  </Td>
                  <Td className="text-xs text-[#ECEEF2] max-w-[360px]">{ev.summary}</Td>
                  <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                    {formatDateTime(ev.createdAt)}
                  </Td>
                  <Td align="right">
                    {ev.acknowledged ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-[#5FD99D]">
                        <Check className="w-3 h-3" />
                        Ack
                      </span>
                    ) : canWrite ? (
                      <Button variant="ghost" size="xs" onClick={() => ack.mutate(ev.id)}>
                        Acknowledge
                      </Button>
                    ) : (
                      <span className="text-[11px] text-[#EAB962]">Open</span>
                    )}
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrapper>
        )}
      </SectionSurface>
    </div>
  );
}
