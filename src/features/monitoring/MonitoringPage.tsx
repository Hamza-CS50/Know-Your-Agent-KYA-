import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Activity, Check, Radio } from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useAgents, useMonitoringEvents } from '../../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import { PaginationBar, TableSkeleton, TableWrapper, Td, Th } from '../../components/ui/DataTable';
import { SeverityMark } from '../../components/ui/StatusIndicators';
import { EmptyState, InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

export function MonitoringPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const [severity, setSeverity] = useState('all');
  const [acknowledged, setAcknowledged] = useState('all');
  const [page, setPage] = useState(1);

  const [agentId, setAgentId] = useState('');
  const [reportedVersion, setReportedVersion] = useState('');
  const [reportedModel, setReportedModel] = useState('');
  const [reportedTools, setReportedTools] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const agentsQuery = useAgents({ page: 1, pageSize: 100 });
  const eventsQuery = useMonitoringEvents({ severity, acknowledged, page, pageSize: 15 });

  const ingest = useMutation({
    mutationFn: () =>
      apiRequest<{ driftDetected: boolean; eventsCreated: number }>('/api/v1/monitoring/ingest', {
        method: 'POST',
        body: {
          agentId,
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
      setNotice({
        tone: 'success',
        text: res.driftDetected
          ? `Manifest drift detected (${res.eventsCreated} alert${res.eventsCreated === 1 ? '' : 's'}) and automatic reassessment triggered.`
          : 'Telemetry matched registered agent manifest baseline.',
      });
      void qc.invalidateQueries({ queryKey: ['monitoring'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      void qc.invalidateQueries({ queryKey: ['agents'] });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to ingest manifest event.',
      });
    },
  });

  const ack = useMutation({
    mutationFn: (eventId: string) =>
      apiRequest(`/api/v1/monitoring/events/${eventId}/acknowledge`, { method: 'POST' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['monitoring'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Runtime Integrity"
        title="Monitoring"
        description="Detect undeclared version changes, model substitutions, and tool expansion against each agent's registered baseline."
      />

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {canWrite && (
        <SectionSurface
          title="Ingest Manifest Telemetry"
          description="Also callable programmatically via POST /api/v1/monitoring/ingest with a scoped API key."
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-3">
              <label className="kya-label" htmlFor="m-agent">
                Agent
              </label>
              <select
                id="m-agent"
                className="kya-select w-full"
                value={agentId}
                onChange={(e) => setAgentId(e.target.value)}
              >
                <option value="">Select agent…</option>
                {(agentsQuery.data?.items ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.version})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="kya-label" htmlFor="m-ver">
                Reported Version
              </label>
              <input
                id="m-ver"
                className="kya-input font-mono"
                placeholder="e.g. 2.1.0"
                value={reportedVersion}
                onChange={(e) => setReportedVersion(e.target.value)}
              />
            </div>
            <div className="sm:col-span-3">
              <label className="kya-label" htmlFor="m-model">
                Reported Model
              </label>
              <input
                id="m-model"
                className="kya-input font-mono"
                placeholder="e.g. gpt-4.1"
                value={reportedModel}
                onChange={(e) => setReportedModel(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="kya-label" htmlFor="m-tools">
                Tools
              </label>
              <input
                id="m-tools"
                className="kya-input font-mono"
                placeholder="shell_exec"
                value={reportedTools}
                onChange={(e) => setReportedTools(e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                variant="primary"
                size="sm"
                className="w-full"
                disabled={!agentId}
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

      <div className="flex items-center gap-2.5 flex-wrap">
        <select
          aria-label="Filter by severity"
          className="kya-select"
          value={severity}
          onChange={(e) => {
            setSeverity(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="moderate">Moderate</option>
          <option value="low">Low</option>
        </select>
        <select
          aria-label="Filter by acknowledgment state"
          className="kya-select"
          value={acknowledged}
          onChange={(e) => {
            setAcknowledged(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All states</option>
          <option value="false">Unacknowledged</option>
          <option value="true">Acknowledged</option>
        </select>
      </div>

      <SectionSurface noPadding>
        {eventsQuery.isLoading ? (
          <TableSkeleton rows={5} columns={6} />
        ) : (eventsQuery.data?.items.length ?? 0) === 0 ? (
          <EmptyState
            icon={<Activity className="w-5 h-5" />}
            title="No monitoring events"
            description="Submit runtime manifest telemetry above or via API to detect undeclared agent drift."
          />
        ) : (
          <>
            <TableWrapper>
              <thead>
                <tr>
                  <Th>Severity</Th>
                  <Th>Agent</Th>
                  <Th>Event Type</Th>
                  <Th>Summary</Th>
                  <Th>Recorded</Th>
                  <Th align="right">Ack</Th>
                </tr>
              </thead>
              <tbody>
                {eventsQuery.data!.items.map((ev) => (
                  <tr key={ev.id} className="hover:bg-white/[0.02]">
                    <Td>
                      <SeverityMark severity={ev.severity} />
                    </Td>
                    <Td>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/agents/${ev.agentId}`)}
                        className="text-xs font-medium text-[#ECEEF2] hover:text-[#7AA2F7] cursor-pointer"
                      >
                        {ev.agentName}
                      </button>
                    </Td>
                    <Td className="font-mono text-[11px] text-[#9BA3B4] whitespace-nowrap">
                      {ev.eventType}
                    </Td>
                    <Td className="text-xs text-[#C9D1DE] max-w-[340px]">{ev.summary}</Td>
                    <Td className="font-mono text-[11px] text-[#6C7486] tabular-nums whitespace-nowrap">
                      {formatDateTime(ev.createdAt)}
                    </Td>
                    <Td align="right">
                      {ev.acknowledged ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-[#5FD99D]">
                          <Check className="w-3 h-3" />
                          Done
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
            <PaginationBar
              total={eventsQuery.data!.total}
              page={eventsQuery.data!.page}
              pageSize={eventsQuery.data!.pageSize}
              onPageChange={setPage}
            />
          </>
        )}
      </SectionSurface>
    </div>
  );
}
