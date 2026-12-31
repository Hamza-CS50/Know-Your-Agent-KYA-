import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RefreshCw, Sparkles } from 'lucide-react';
import { apiRequest, ApiError } from '../../../api/client';
import type { AgentDetail } from '../../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { formatDateTime, shortenHash } from '../../../lib/format';
import { Button } from '../../../components/ui/Button';
import { TableWrapper, Td, Th } from '../../../components/ui/DataTable';
import { RiskIndicator, SeverityMark } from '../../../components/ui/StatusIndicators';
import { InlineAlert, KeyValueGrid, SectionSurface } from '../../../components/ui/Surface';

export function RiskAssessmentSection({
  agent,
  onNotify,
}: {
  agent: AgentDetail;
  onNotify: (tone: 'success' | 'error', text: string) => void;
}) {
  const qc = useQueryClient();
  const { canWrite } = useAuth();
  const latest = agent.assessments[0] ?? null;
  const [reproStatus, setReproStatus] = useState<{ matches: boolean; message: string } | null>(null);

  const rerun = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/agents/${agent.id}/assessments`, {
        method: 'POST',
        body: { reason: 'Manual reassessment triggered from agent risk view' },
      }),
    onSuccess: () => {
      setReproStatus(null);
      onNotify('success', 'Deterministic risk assessment v2.0.0 completed.');
      void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to re-run assessment.');
    },
  });

  const reproduce = useMutation({
    mutationFn: (assessmentId: string) =>
      apiRequest<{ matches: boolean; expectedScore: number; reproducedScore: number }>(
        `/api/v1/assessments/${assessmentId}/reproduce`,
        { method: 'POST' },
      ),
    onSuccess: (res) => {
      setReproStatus({
        matches: res.matches,
        message: res.matches
          ? `Reproducibility confirmed: stored score ${res.expectedScore} matches recomputed score ${res.reproducedScore}.`
          : `Mismatch detected: stored ${res.expectedScore} vs recomputed ${res.reproducedScore}.`,
      });
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Unable to verify reproducibility.');
    },
  });

  const aiAnalysis = useMutation({
    mutationFn: () => apiRequest(`/api/v1/agents/${agent.id}/ai-analysis`, { method: 'POST' }),
    onSuccess: () => {
      onNotify('success', 'Advisory analysis appended. Deterministic risk score remains authoritative.');
      void qc.invalidateQueries({ queryKey: ['agent', agent.id] });
    },
    onError: (err) => {
      onNotify('error', err instanceof ApiError ? err.message : 'Advisory analysis unavailable.');
    },
  });

  if (!latest) {
    return (
      <SectionSurface title="Risk Assessment">
        <p className="text-xs text-[#6C7486] mb-3">No deterministic assessment recorded yet.</p>
        {canWrite && (
          <Button variant="primary" size="sm" loading={rerun.isPending} onClick={() => rerun.mutate()}>
            Run Assessment v2.0.0
          </Button>
        )}
      </SectionSurface>
    );
  }

  const categories = Object.values(latest.categoryScores ?? {});

  return (
    <div className="space-y-5">
      <SectionSurface
        title="Assessment Summary"
        description={`Policy ${latest.policyVersion} · Agent manifest v${latest.agentVersion} · Config hash ${shortenHash(latest.scoringConfigHash, 12, 6)}`}
        actions={
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="xs"
              loading={reproduce.isPending}
              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
              onClick={() => reproduce.mutate(latest.id)}
            >
              Verify Reproducibility
            </Button>
            {canWrite && (
              <Button
                variant="primary"
                size="xs"
                loading={rerun.isPending}
                icon={<RefreshCw className="w-3.5 h-3.5" />}
                onClick={() => rerun.mutate()}
              >
                Re-run Assessment
              </Button>
            )}
          </div>
        }
      >
        <div className="space-y-4">
          {reproStatus && (
            <InlineAlert tone={reproStatus.matches ? 'success' : 'error'}>
              {reproStatus.message}
            </InlineAlert>
          )}
          <KeyValueGrid
            columns={4}
            items={[
              {
                label: 'Total Risk Score',
                value: <span className="font-mono text-lg font-semibold tabular-nums">{latest.totalScore} / 100</span>,
              },
              {
                label: 'Classification',
                value: <RiskIndicator classification={latest.classification} />,
              },
              {
                label: 'Assessment Version',
                value: `Policy ${latest.policyVersion}`,
                mono: true,
              },
              {
                label: 'Evaluated At',
                value: formatDateTime(latest.createdAt),
                mono: true,
              },
            ]}
          />
          {latest.criticalOverride && (
            <InlineAlert tone="error">
              Critical override triggered: this agent requires explicit reviewer override justification before approval or credential issuance.
            </InlineAlert>
          )}
        </div>
      </SectionSurface>

      {/* Weighted Category Breakdown (Table + clean linear bar — no circular gauges) */}
      <SectionSurface
        title="Weighted Category Breakdown"
        description="Deterministic contribution of each evaluation dimension to the total score."
        noPadding
      >
        <TableWrapper>
          <thead>
            <tr>
              <Th>Dimension</Th>
              <Th align="right">Weight</Th>
              <Th align="right">Raw Score</Th>
              <Th align="right">Contribution</Th>
              <Th>Rationale</Th>
            </tr>
          </thead>
          <tbody>
            {categories.map((cat) => (
              <tr key={cat.category}>
                <Td className="font-medium text-[#ECEEF2] whitespace-nowrap">{cat.label}</Td>
                <Td align="right" className="font-mono text-xs text-[#9BA3B4] tabular-nums">
                  {Math.round(cat.weight * 100)}%
                </Td>
                <Td align="right" className="font-mono text-xs text-[#ECEEF2] tabular-nums">
                  {cat.rawScore}
                </Td>
                <Td align="right" className="font-mono text-xs text-[#7AA2F7] tabular-nums">
                  {cat.weightedContribution.toFixed(1)}
                </Td>
                <Td className="text-xs text-[#9BA3B4] max-w-[340px]">{cat.rationale}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrapper>
      </SectionSurface>

      {/* Structured Findings */}
      <SectionSurface
        title={`Deterministic Findings (${latest.findings.length})`}
        description={`Every finding carries severity, concrete evidence reference, operational impact, explanation, remediation, and assessment version.`}
        noPadding
      >
        {latest.findings.length === 0 ? (
          <div className="p-6 text-xs text-[#5FD99D]">No risk findings flagged in policy {latest.policyVersion}.</div>
        ) : (
          <div className="divide-y divide-white/[0.07]">
            {latest.findings.map((f) => (
              <article key={f.id} className="p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <SeverityMark severity={f.severity} />
                    <h3 className="text-[13px] font-semibold text-[#ECEEF2] truncate">{f.title}</h3>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[10.5px] text-[#6C7486] shrink-0">
                    <span>{f.findingCode}</span>
                    <span>policy {latest.policyVersion}</span>
                  </div>
                </div>
                <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-[0.05em] text-[#6C7486] font-medium">
                      Evidence
                    </dt>
                    <dd className="mt-0.5 font-mono text-[11.5px] text-[#7AA2F7] break-words">
                      {f.evidenceRef}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-[0.05em] text-[#6C7486] font-medium">
                      Impact
                    </dt>
                    <dd className="mt-0.5 text-[#C9D1DE] leading-relaxed">{f.impact}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-[0.05em] text-[#6C7486] font-medium">
                      Explanation
                    </dt>
                    <dd className="mt-0.5 text-[#9BA3B4] leading-relaxed">{f.reason}</dd>
                  </div>
                  <div>
                    <dt className="text-[10.5px] uppercase tracking-[0.05em] text-[#6C7486] font-medium">
                      Remediation
                    </dt>
                    <dd className="mt-0.5 text-[#8BE6B8] leading-relaxed">{f.remediation}</dd>
                  </div>
                </dl>
              </article>
            ))}
          </div>
        )}
      </SectionSurface>

      {/* Isolated Advisory AI Analysis */}
      <SectionSurface
        title="Supplementary Advisory Analysis"
        description="Isolated qualitative review. Never alters or overrides the deterministic v2.0.0 score."
        actions={
          canWrite ? (
            <Button
              variant="secondary"
              size="xs"
              loading={aiAnalysis.isPending}
              icon={<Sparkles className="w-3.5 h-3.5" />}
              onClick={() => aiAnalysis.mutate()}
            >
              Run Advisory Analysis
            </Button>
          ) : undefined
        }
      >
        {latest.aiAnalyses.length === 0 ? (
          <p className="text-xs text-[#6C7486]">No advisory analyses recorded for this assessment version.</p>
        ) : (
          <div className="space-y-4">
            {latest.aiAnalyses.map((item) => (
              <div key={item.id} className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2 text-[#6C7486] font-mono text-[10.5px]">
                  <span>NON-AUTHORITATIVE · {item.model}</span>
                  <span>{formatDateTime(item.createdAt)}</span>
                </div>
                <p className="text-[#C9D1DE] leading-relaxed">{item.summary}</p>
                {item.recommendations.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1 text-[#9BA3B4]">
                    {item.recommendations.map((rec, i) => (
                      <li key={i}>{rec}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionSurface>
    </div>
  );
}
