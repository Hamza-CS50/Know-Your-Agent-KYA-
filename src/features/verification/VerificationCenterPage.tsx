import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  MessageSquarePlus,
  Search,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { apiRequest, ApiError } from '../../api/client';
import { useAgent, useAgentOwnership, useReviewQueue } from '../../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { formatBytes, formatDateTime } from '../../lib/format';
import { Button } from '../../components/ui/Button';
import {
  RiskIndicator,
  SeverityMark,
  StatusIndicator,
  VerifyMark,
} from '../../components/ui/StatusIndicators';
import { EmptyState, InlineAlert, PageHeader, SectionSurface } from '../../components/ui/Surface';

export function VerificationCenterPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const qc = useQueryClient();
  const { isReviewer, canWrite } = useAuth();
  const queueQuery = useReviewQueue();
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [infoNote, setInfoNote] = useState('');
  const [showInfoForm, setShowInfoForm] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const filteredQueue = useMemo(() => {
    const items = queueQuery.data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.name.toLowerCase().includes(q) ||
        i.kyaId.toLowerCase().includes(q) ||
        i.developerName.toLowerCase().includes(q),
    );
  }, [queueQuery.data, search]);

  useEffect(() => {
    if (!selectedId && filteredQueue.length > 0) {
      setSelectedId(filteredQueue[0].agentId);
    }
  }, [filteredQueue, selectedId]);

  const activeAgent = useAgent(selectedId);
  const activeOwnership = useAgentOwnership(selectedId);
  const agent = activeAgent.data ?? null;
  const latestAssessment = agent?.assessments[0] ?? null;

  const submitDecision = useMutation({
    mutationFn: (decision: 'verified' | 'verified_with_restrictions' | 'rejected') =>
      apiRequest(`/api/v1/agents/${selectedId}/review`, {
        method: 'POST',
        body: {
          decision,
          notes: notes.trim(),
          overrideReason: overrideReason.trim() || undefined,
        },
      }),
    onSuccess: (_res, decision) => {
      setNotes('');
      setOverrideReason('');
      setNotice({
        tone: 'success',
        text: `Review decision "${decision.replace(/_/g, ' ')}" recorded in the audit ledger.`,
      });
      void qc.invalidateQueries({ queryKey: ['review-queue'] });
      void qc.invalidateQueries({ queryKey: ['agent', selectedId] });
      void qc.invalidateQueries({ queryKey: ['agents'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to record review decision.',
      });
    },
  });

  const requestInfo = useMutation({
    mutationFn: () =>
      apiRequest(`/api/v1/agents/${selectedId}/assessments`, {
        method: 'POST',
        body: { reason: `INFO_REQUESTED: ${infoNote.trim()}` },
      }),
    onSuccess: () => {
      setInfoNote('');
      setShowInfoForm(false);
      setNotice({
        tone: 'success',
        text: 'Additional information request logged to the agent audit ledger and assessment history.',
      });
      void qc.invalidateQueries({ queryKey: ['agent', selectedId] });
      void qc.invalidateQueries({ queryKey: ['audit'] });
    },
    onError: (err) => {
      setNotice({
        tone: 'error',
        text: err instanceof ApiError ? err.message : 'Unable to log information request.',
      });
    },
  });

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Authorization Workspace"
        title="Verification Center"
        description="Inspect ownership proof, uploaded evidence, and deterministic risk findings before authorizing agent trust decisions."
      />

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {(queueQuery.data?.items.length ?? 0) === 0 && !queueQuery.isLoading ? (
        <SectionSurface>
          <EmptyState
            icon={<ShieldCheck className="w-5 h-5" />}
            title="Verification queue is clear"
            description="All registered agents have been reviewed. New registrations or manifest drift reassessments appear here automatically."
            actions={
              <Button variant="secondary" size="sm" onClick={() => onNavigate('/agents')}>
                Open Agent Registry
              </Button>
            }
          />
        </SectionSurface>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Queue Rail */}
          <SectionSurface
            className="lg:col-span-4 lg:sticky lg:top-16"
            title={`Queue (${filteredQueue.length})`}
            noPadding
          >
            <div className="p-2.5 border-b border-white/[0.07]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6C7486] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  className="kya-input pl-8"
                  placeholder="Filter queue…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <ul className="divide-y divide-white/[0.06] max-h-[68vh] overflow-y-auto">
              {filteredQueue.map((item) => {
                const active = item.agentId === selectedId;
                return (
                  <li key={item.agentId}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(item.agentId);
                        setShowInfoForm(false);
                        setNotice(null);
                      }}
                      className={`w-full px-3.5 py-3 text-left transition-colors cursor-pointer min-w-0 ${
                        active ? 'bg-white/[0.06]' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <span className="text-[13px] font-medium text-[#ECEEF2] truncate">
                          {item.name}
                        </span>
                        <RiskIndicator
                          classification={item.riskClassification}
                          score={item.riskScore}
                        />
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#6C7486]">
                        <span className="font-mono truncate">{item.kyaId}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {item.findingCount} finding{item.findingCount === 1 ? '' : 's'}
                        </span>
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <StatusIndicator status={item.status} />
                        {item.criticalOverride && (
                          <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-[#F08080]">
                            Override req.
                          </span>
                        )}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </SectionSurface>

          {/* Right Split Review Workspace */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            {!agent ? (
              <SectionSurface>
                <div className="p-8 text-center text-xs text-[#6C7486]">
                  {activeAgent.isLoading ? 'Loading review dossier…' : 'Select an agent from the queue to inspect.'}
                </div>
              </SectionSurface>
            ) : (
              <>
                {/* Dossier Header */}
                <SectionSurface
                  title={agent.name}
                  description={`${agent.kyaId} · v${agent.version} · ${agent.environment} · ${agent.developerName}`}
                  actions={
                    <Button
                      variant="ghost"
                      size="xs"
                      icon={<ExternalLink className="w-3 h-3" />}
                      onClick={() => onNavigate(`/agents/${agent.id}`)}
                    >
                      Full Profile
                    </Button>
                  }
                >
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                    <div className="flex items-center gap-2">
                      <VerifyMark ok={agent.identityVerified} />
                      <span className="text-[#C9D1DE]">Identity</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <VerifyMark ok={agent.domainVerified} />
                      <span className="text-[#C9D1DE]">Domain DNS</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <VerifyMark ok={agent.configurationAssessed} />
                      <span className="text-[#C9D1DE]">Assessed</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <VerifyMark ok={(activeOwnership.data?.evidence.length ?? 0) > 0} />
                      <span className="text-[#C9D1DE]">
                        Evidence ({activeOwnership.data?.evidence.length ?? 0})
                      </span>
                    </div>
                  </div>
                </SectionSurface>

                {/* Evidence Inspection */}
                <SectionSurface
                  title={`Submitted Evidence (${activeOwnership.data?.evidence.length ?? 0})`}
                  noPadding
                >
                  {(activeOwnership.data?.evidence.length ?? 0) === 0 ? (
                    <div className="px-4 py-5 text-xs text-[#6C7486]">
                      No evidence files attached. Reviewers may request additional information below.
                    </div>
                  ) : (
                    <ul className="divide-y divide-white/[0.06]">
                      {activeOwnership.data!.evidence.map((ev) => (
                        <li
                          key={ev.id}
                          className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="text-[#ECEEF2] font-medium truncate">
                              {ev.originalFilename}
                            </div>
                            <div className="font-mono text-[10.5px] text-[#6C7486]">
                              {formatBytes(ev.byteSize)} · {formatDateTime(ev.createdAt)}
                            </div>
                          </div>
                          <a
                            href={`/api/v1/evidence/${ev.id}/download`}
                            className="inline-flex items-center gap-1.5 text-xs text-[#7AA2F7] hover:underline shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Inspect
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </SectionSurface>

                {/* Findings Evaluation */}
                <SectionSurface
                  title={`Risk Findings (${latestAssessment?.findings.length ?? 0})`}
                  description={
                    latestAssessment
                      ? `Policy ${latestAssessment.policyVersion} · Score ${latestAssessment.totalScore}/100 (${latestAssessment.classification})`
                      : 'No assessment available'
                  }
                  noPadding
                >
                  {!latestAssessment || latestAssessment.findings.length === 0 ? (
                    <div className="px-4 py-6 text-xs text-[#5FD99D]">
                      No risk findings flagged by policy engine.
                    </div>
                  ) : (
                    <div className="divide-y divide-white/[0.06]">
                      {latestAssessment.findings.map((f) => (
                        <div key={f.id} className="p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2.5">
                              <SeverityMark severity={f.severity} />
                              <span className="text-[13px] font-medium text-[#ECEEF2]">{f.title}</span>
                            </div>
                            <span className="font-mono text-[10.5px] text-[#6C7486]">
                              {f.evidenceRef}
                            </span>
                          </div>
                          <p className="text-xs text-[#9BA3B4] leading-relaxed">{f.reason}</p>
                          <p className="text-xs text-[#8BE6B8] leading-relaxed">
                            Remediation: {f.remediation}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </SectionSurface>

                {/* Decision Console */}
                <SectionSurface
                  title="Authorization Decision"
                  description={
                    isReviewer
                      ? 'Decisions are server-enforced, policy-gated, and appended to the hash-chained audit ledger.'
                      : 'Read-only access: only Owners, Admins, and Security Officers may submit trust decisions.'
                  }
                >
                  <div className="space-y-4">
                    {latestAssessment?.criticalOverride && (
                      <InlineAlert tone="error">
                        Critical risk override is active. Approving this agent requires documented override justification.
                      </InlineAlert>
                    )}

                    {isReviewer && (
                      <>
                        <div>
                          <label className="kya-label" htmlFor="rev-notes">
                            Reviewer Notes (min 5 characters)
                          </label>
                          <textarea
                            id="rev-notes"
                            rows={3}
                            className="kya-input"
                            placeholder="Document verification findings, restrictions, or rejection rationale…"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                          />
                        </div>

                        {latestAssessment?.criticalOverride && (
                          <div>
                            <label className="kya-label" htmlFor="rev-override">
                              Critical Override Justification
                            </label>
                            <textarea
                              id="rev-override"
                              rows={2}
                              className="kya-input"
                              placeholder="Required compensating controls and executive sign-off reference…"
                              value={overrideReason}
                              onChange={(e) => setOverrideReason(e.target.value)}
                            />
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/[0.07]">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<MessageSquarePlus className="w-3.5 h-3.5" />}
                            onClick={() => setShowInfoForm((v) => !v)}
                          >
                            Request More Info
                          </Button>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="danger"
                              size="sm"
                              disabled={notes.trim().length < 5 || submitDecision.isPending}
                              icon={<XCircle className="w-3.5 h-3.5" />}
                              onClick={() => submitDecision.mutate('rejected')}
                            >
                              Reject
                            </Button>
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={notes.trim().length < 5 || submitDecision.isPending}
                              onClick={() => submitDecision.mutate('verified_with_restrictions')}
                            >
                              Approve w/ Restrictions
                            </Button>
                            <Button
                              variant="verify"
                              size="sm"
                              disabled={notes.trim().length < 5 || submitDecision.isPending}
                              icon={<CheckCircle2 className="w-3.5 h-3.5" />}
                              onClick={() => submitDecision.mutate('verified')}
                            >
                              Approve
                            </Button>
                          </div>
                        </div>
                      </>
                    )}

                    {showInfoForm && canWrite && (
                      <div className="p-3.5 rounded-md border border-white/[0.1] bg-[#0A0B0E] space-y-2.5">
                        <label className="kya-label" htmlFor="info-request-note">
                          Additional Information Request (persisted in audit trail)
                        </label>
                        <textarea
                          id="info-request-note"
                          rows={2}
                          className="kya-input"
                          placeholder="Specify missing evidence artifacts, DNS records, or scope clarifications…"
                          value={infoNote}
                          onChange={(e) => setInfoNote(e.target.value)}
                        />
                        <div className="flex justify-end gap-2">
                          <Button variant="ghost" size="xs" onClick={() => setShowInfoForm(false)}>
                            Cancel
                          </Button>
                          <Button
                            variant="primary"
                            size="xs"
                            loading={requestInfo.isPending}
                            disabled={infoNote.trim().length < 5}
                            onClick={() => requestInfo.mutate()}
                          >
                            Log Request
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                </SectionSurface>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
