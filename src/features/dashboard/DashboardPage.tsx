import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Bot,
  Database,
  Plus,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiRequest, ApiError } from '../../api/client';
import {
  useAgents,
  useCredentials,
  useDashboard,
  useMonitoringEvents,
  useReviewQueue,
} from '../../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { formatDateShort, formatDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import {
  EmptyState,
  InlineAlert,
  PageHeader,
  SectionSurface,
} from '../../components/ui/Surface';
import { RiskIndicator, SeverityMark, StatusIndicator } from '../../components/ui/StatusIndicators';

const PIPELINE_STAGES: Array<{ key: string; label: string; color: string }> = [
  { key: 'draft', label: 'Draft', color: '#6C7486' },
  { key: 'pending_verification', label: 'Pending', color: '#E0A23A' },
  { key: 'under_review', label: 'Under Review', color: '#4E82F0' },
  { key: 'verified_with_restrictions', label: 'Restricted', color: '#D48A45' },
  { key: 'verified', label: 'Verified', color: '#2FBE7A' },
  { key: 'rejected', label: 'Rejected / Halted', color: '#E35656' },
];

const RISK_COLORS: Record<string, string> = {
  low: '#2FBE7A',
  moderate: '#E0A23A',
  high: '#EB7B3E',
  critical: '#E35656',
};

export function DashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const { canWrite, isReviewer } = useAuth();
  const [environment, setEnvironment] = useState('all');
  const [risk, setRisk] = useState('all');
  const [status, setStatus] = useState('all');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const dash = useDashboard({ environment, risk, status });
  const agentsRes = useAgents({ page: 1, pageSize: 100 });
  const queueRes = useReviewQueue();
  const credsRes = useCredentials({ page: 1, pageSize: 100 });
  const monitoringRes = useMonitoringEvents({ page: 1, pageSize: 6 });

  const loadSamples = useMutation({
    mutationFn: () =>
      apiRequest<{ createdAgents: number }>('/api/v1/organization/load-samples', { method: 'POST' }),
    onSuccess: (res) => {
      setNotice({
        tone: 'success',
        text: `Loaded ${res.createdAgents} sample agent scenarios with real Ed25519 credentials, risk assessments, and audit records.`,
      });
      void qc.invalidateQueries();
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to load sample scenarios.',
      });
    },
  });

  const pipelineCounts = useMemo(() => {
    const items = agentsRes.data?.items ?? [];
    const counts: Record<string, number> = {
      draft: 0,
      pending_verification: 0,
      under_review: 0,
      verified_with_restrictions: 0,
      verified: 0,
      rejected: 0,
    };
    for (const a of items) {
      if (a.status === 'rejected' || a.status === 'suspended' || a.status === 'revoked' || a.status === 'expired') {
        counts.rejected += 1;
      } else if (a.status in counts) {
        counts[a.status] += 1;
      }
    }
    return counts;
  }, [agentsRes.data]);

  const credentialCounts = useMemo(() => {
    const items = credsRes.data?.items ?? [];
    const now = Date.now();
    let active = 0;
    let expired = 0;
    let revoked = 0;
    for (const c of items) {
      if (c.status === 'revoked') revoked += 1;
      else if (c.status === 'expired' || new Date(c.expiresAt).getTime() <= now) expired += 1;
      else active += 1;
    }
    return { active, expired, revoked, total: credsRes.data?.total ?? items.length };
  }, [credsRes.data]);

  const data = dash.data;
  const totalAgents = agentsRes.data?.total ?? 0;
  const reviewQueue = queueRes.data?.items ?? [];
  const securityEvents = monitoringRes.data?.items ?? [];
  const riskTotal = (data?.riskDistribution ?? []).reduce((sum, r) => sum + r.count, 0);
  const pipelineTotal = Object.values(pipelineCounts).reduce((sum, v) => sum + v, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations Console"
        title="Trust Overview"
        description="Live posture across registered AI agents, verification gates, issued Ed25519 credentials, and drift monitoring."
        actions={
          <>
            <select
              aria-label="Filter by environment"
              className="kya-select"
              value={environment}
              onChange={(e) => setEnvironment(e.target.value)}
            >
              <option value="all">All environments</option>
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>
            <select
              aria-label="Filter by risk"
              className="kya-select"
              value={risk}
              onChange={(e) => setRisk(e.target.value)}
            >
              <option value="all">All risk levels</option>
              <option value="low">Low risk</option>
              <option value="moderate">Moderate risk</option>
              <option value="high">High risk</option>
              <option value="critical">Critical risk</option>
            </select>
            <select
              aria-label="Filter by status"
              className="kya-select hidden md:block"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">All statuses</option>
              <option value="verified">Verified</option>
              <option value="verified_with_restrictions">Restricted</option>
              <option value="pending_verification">Pending</option>
              <option value="under_review">Under Review</option>
              <option value="rejected">Rejected</option>
            </select>
          </>
        }
      />

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {dash.isError && (
        <InlineAlert tone="error">
          Failed to load trust overview metrics. Refresh the page or verify backend connectivity.
        </InlineAlert>
      )}

      {!dash.isLoading && data && data.kpis.totalAgents === 0 && environment === 'all' && risk === 'all' && status === 'all' ? (
        <SectionSurface>
          <EmptyState
            icon={<Bot className="w-5 h-5" />}
            title="No agents registered in this workspace"
            description="Register an AI agent to run the deterministic v2.0.0 risk engine, verify domain ownership, and issue Ed25519 credentials. Reviewers can also populate realistic sample scenarios."
            actions={
              <>
                {canWrite && (
                  <Button
                    variant="primary"
                    onClick={() => onNavigate('/agents/new')}
                    icon={<Plus className="w-3.5 h-3.5" />}
                  >
                    Register First Agent
                  </Button>
                )}
                {isReviewer && (
                  <Button
                    variant="secondary"
                    loading={loadSamples.isPending}
                    onClick={() => loadSamples.mutate()}
                    icon={<Database className="w-3.5 h-3.5" />}
                  >
                    Load Sample Scenarios
                  </Button>
                )}
              </>
            }
          />
        </SectionSurface>
      ) : (
        <>
          {/* Single-elevation hairline KPI strip */}
          <div className="bg-white/[0.07] border border-white/[0.08] rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-px overflow-hidden">
            {[
              { label: 'Total Agents', value: data?.kpis.totalAgents ?? '—', tone: 'text-[#ECEEF2]', go: '/agents' },
              { label: 'Verified / Restricted', value: data?.kpis.verified ?? '—', tone: 'text-[#5FD99D]', go: '/agents' },
              { label: 'Pending Review', value: data?.kpis.pendingReview ?? '—', tone: 'text-[#EAB962]', go: '/reviews' },
              { label: 'High / Critical', value: data?.kpis.highOrCritical ?? '—', tone: 'text-[#F08080]', go: '/agents' },
              { label: 'Active Credentials', value: data?.kpis.activeCredentials ?? '—', tone: 'text-[#ECEEF2]', go: '/credentials' },
              { label: 'Open Alerts', value: data?.kpis.openAlerts ?? '—', tone: (data?.kpis.openAlerts ?? 0) > 0 ? 'text-[#F09A6A]' : 'text-[#9BA3B4]', go: '/monitoring' },
            ].map((kpi) => (
              <button
                key={kpi.label}
                type="button"
                onClick={() => onNavigate(kpi.go)}
                className="bg-[#0F1115] px-4 py-3.5 text-left hover:bg-[#14171D] transition-colors cursor-pointer min-w-0"
              >
                <div className="text-[11px] font-medium text-[#6C7486] truncate">{kpi.label}</div>
                <div className={`mt-1 font-display text-[22px] leading-7 font-semibold tabular-nums ${kpi.tone}`}>
                  {dash.isLoading ? '–' : kpi.value}
                </div>
              </button>
            ))}
          </div>

          {/* Verification Pipeline */}
          <SectionSurface
            title="Verification Pipeline"
            description={
              totalAgents > 0
                ? `Current lifecycle state across ${pipelineTotal} workspace agent${pipelineTotal === 1 ? '' : 's'}`
                : 'No agents registered'
            }
            actions={
              <Button
                variant="ghost"
                size="xs"
                onClick={() => onNavigate('/reviews')}
              >
                Open Review Workspace
                <ArrowRight className="w-3 h-3" />
              </Button>
            }
          >
            <div className="space-y-4">
              <div className="h-2.5 w-full rounded-sm bg-white/[0.04] overflow-hidden flex gap-px">
                {PIPELINE_STAGES.map((stage) => {
                  const count = pipelineCounts[stage.key] ?? 0;
                  if (count === 0 || pipelineTotal === 0) return null;
                  const pct = (count / pipelineTotal) * 100;
                  return (
                    <div
                      key={stage.key}
                      title={`${stage.label}: ${count}`}
                      style={{ width: `${pct}%`, backgroundColor: stage.color }}
                      className="h-full transition-all"
                    />
                  );
                })}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {PIPELINE_STAGES.map((stage) => {
                  const count = pipelineCounts[stage.key] ?? 0;
                  const pct = pipelineTotal > 0 ? Math.round((count / pipelineTotal) * 100) : 0;
                  return (
                    <div key={stage.key} className="min-w-0">
                      <div className="flex items-center gap-1.5 text-[11px] text-[#9BA3B4]">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: stage.color }}
                        />
                        <span className="truncate">{stage.label}</span>
                      </div>
                      <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                        <span className="text-base font-semibold text-[#ECEEF2] font-mono">{count}</span>
                        <span className="text-[11px] text-[#6C7486] font-mono">{pct}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </SectionSurface>

          {/* Activity + Risk Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <SectionSurface
              className="lg:col-span-7"
              title="Agent Registration Activity"
              description="Cumulative persisted registrations over time"
            >
              {data && data.registrationTrend.length > 0 ? (
                <div className="h-[220px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={data.registrationTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                      <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis
                        dataKey="date"
                        stroke="#6C7486"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        tickFormatter={(v) => String(v).slice(5)}
                      />
                      <YAxis
                        stroke="#6C7486"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#14171D',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '6px',
                          fontSize: '12px',
                          color: '#ECEEF2',
                        }}
                        labelStyle={{ color: '#9BA3B4', marginBottom: 4 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="total"
                        name="Cumulative Agents"
                        stroke="#4E82F0"
                        strokeWidth={1.75}
                        dot={{ r: 2.5, fill: '#4E82F0', strokeWidth: 0 }}
                        activeDot={{ r: 4, fill: '#ECEEF2' }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[220px] flex items-center justify-center text-xs text-[#6C7486]">
                  No activity matching current filters.
                </div>
              )}
            </SectionSurface>

            <SectionSurface
              className="lg:col-span-5"
              title="Risk Distribution"
              description="Deterministic v2.0.0 classification breakdown"
            >
              <div className="space-y-4 py-1">
                {(data?.riskDistribution ?? []).map((bucket) => {
                  const pct = riskTotal > 0 ? Math.round((bucket.count / riskTotal) * 100) : 0;
                  const color = RISK_COLORS[bucket.key] ?? '#8A93A6';
                  return (
                    <div key={bucket.key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-[#ECEEF2] font-medium flex items-center gap-2">
                          <span
                            className="w-1.5 h-1.5 shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          {bucket.name}
                        </span>
                        <span className="font-mono text-[11px] text-[#9BA3B4] tabular-nums">
                          {bucket.count} <span className="text-[#6C7486]">({pct}%)</span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-white/[0.05] rounded-sm overflow-hidden">
                        <div
                          className="h-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Credential Status compact summary */}
              <div className="mt-6 pt-4 border-t border-white/[0.07]">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#6C7486]">
                    Credential Status
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/credentials')}
                    className="text-[11px] text-[#7AA2F7] hover:underline cursor-pointer"
                  >
                    Manage vault
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <div className="text-[11px] text-[#9BA3B4]">Active</div>
                    <div className="font-mono text-base font-semibold text-[#5FD99D] tabular-nums">
                      {credentialCounts.active}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9BA3B4]">Expired</div>
                    <div className="font-mono text-base font-semibold text-[#F09A6A] tabular-nums">
                      {credentialCounts.expired}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#9BA3B4]">Revoked</div>
                    <div className="font-mono text-base font-semibold text-[#F08080] tabular-nums">
                      {credentialCounts.revoked}
                    </div>
                  </div>
                </div>
              </div>
            </SectionSurface>
          </div>

          {/* Review Tasks + Recent Security Events */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <SectionSurface
              className="lg:col-span-6"
              title="Outstanding Review Tasks"
              description={`${reviewQueue.length} agent${reviewQueue.length === 1 ? '' : 's'} awaiting authorization decision`}
              noPadding
              actions={
                <Button variant="ghost" size="xs" onClick={() => onNavigate('/reviews')}>
                  View queue
                </Button>
              }
            >
              {reviewQueue.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-[#6C7486]">
                  No outstanding review tasks.
                </div>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {reviewQueue.slice(0, 6).map((item) => (
                    <li key={item.agentId}>
                      <button
                        type="button"
                        onClick={() => onNavigate('/reviews')}
                        className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.025] transition-colors text-left cursor-pointer min-w-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-medium text-[#ECEEF2] truncate">
                              {item.name}
                            </span>
                            <span className="font-mono text-[10.5px] text-[#6C7486] hidden sm:inline shrink-0">
                              {item.kyaId}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[#6C7486]">
                            <span className="truncate">{item.developerName}</span>
                            <span className="capitalize">{item.environment}</span>
                            <span className="font-mono tabular-nums">
                              {item.findingCount} finding{item.findingCount === 1 ? '' : 's'}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0 flex flex-col items-end gap-1">
                          <RiskIndicator classification={item.riskClassification} score={item.riskScore} />
                          <StatusIndicator status={item.status} />
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </SectionSurface>

            <SectionSurface
              className="lg:col-span-6"
              title="Recent Security Events"
              description="Monitoring drift alerts and immutable audit transitions"
              noPadding
              actions={
                <Button variant="ghost" size="xs" onClick={() => onNavigate('/audit')}>
                  Audit center
                </Button>
              }
            >
              {securityEvents.length === 0 && (data?.recentActivity?.length ?? 0) === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-[#6C7486]">
                  No security events recorded yet.
                </div>
              ) : (
                <ul className="divide-y divide-white/[0.06]">
                  {securityEvents.slice(0, 3).map((ev) => (
                    <li key={ev.id} className="px-4 py-3 flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <SeverityMark severity={ev.severity} />
                          <span className="text-xs font-medium text-[#ECEEF2] truncate">
                            {ev.agentName}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#9BA3B4] line-clamp-1">{ev.summary}</p>
                      </div>
                      <span className="font-mono text-[10.5px] text-[#6C7486] shrink-0 tabular-nums">
                        {formatDateShort(ev.createdAt)}
                      </span>
                    </li>
                  ))}
                  {(data?.recentActivity ?? []).slice(0, 4).map((act) => (
                    <li key={act.id} className="px-4 py-3 flex items-start justify-between gap-3 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-[11px] text-[#7AA2F7] shrink-0">
                            #{act.seq}
                          </span>
                          <span className="font-mono text-[11.5px] text-[#ECEEF2] truncate">
                            {act.eventType}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6C7486] truncate">
                          {act.actorName}
                          {act.agentName ? ` · ${act.agentName}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-[10.5px] text-[#6C7486] shrink-0 tabular-nums">
                        {formatDateTime(act.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </SectionSurface>
          </div>
        </>
      )}
    </div>
  );
}
