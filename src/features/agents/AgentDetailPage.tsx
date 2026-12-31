import { useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useAgent, useAgentOwnership } from '../../api/hooks';
import { Button } from '../../components/ui/Button';
import { RiskIndicator, StatusIndicator } from '../../components/ui/StatusIndicators';
import { InlineAlert } from '../../components/ui/Surface';
import { IdentitySection } from './sections/IdentitySection';
import { OwnershipSection } from './sections/OwnershipSection';
import { CapabilitiesSection } from './sections/CapabilitiesSection';
import { PermissionsSection } from './sections/PermissionsSection';
import { EvidenceSection } from './sections/EvidenceSection';
import { RiskAssessmentSection } from './sections/RiskAssessmentSection';
import { CredentialsSection } from './sections/CredentialsSection';
import { MonitoringSection } from './sections/MonitoringSection';
import { AuditHistorySection } from './sections/AuditHistorySection';

type SectionId =
  | 'identity'
  | 'ownership'
  | 'capabilities'
  | 'permissions'
  | 'evidence'
  | 'risk'
  | 'credentials'
  | 'monitoring'
  | 'audit';

const SECTIONS: Array<{ id: SectionId; label: string }> = [
  { id: 'identity', label: 'Identity' },
  { id: 'ownership', label: 'Ownership' },
  { id: 'capabilities', label: 'Capabilities' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'evidence', label: 'Evidence' },
  { id: 'risk', label: 'Risk Assessment' },
  { id: 'credentials', label: 'Credentials' },
  { id: 'monitoring', label: 'Monitoring' },
  { id: 'audit', label: 'Audit History' },
];

export function AgentDetailPage({
  agentId,
  onNavigate,
}: {
  agentId: string;
  onNavigate: (path: string) => void;
}) {
  const [section, setSection] = useState<SectionId>('identity');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const agentQuery = useAgent(agentId);
  const ownershipQuery = useAgentOwnership(agentId);

  const notify = (tone: 'success' | 'error', text: string) => {
    setNotice({ tone, text });
  };

  if (agentQuery.isLoading) {
    return (
      <div className="space-y-4 py-6">
        <div className="h-6 w-48 bg-white/[0.06] rounded animate-pulse" />
        <div className="h-4 w-80 bg-white/[0.04] rounded animate-pulse" />
        <div className="h-64 bg-[#0F1115] border border-white/[0.08] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (agentQuery.isError || !agentQuery.data) {
    return (
      <div className="space-y-4">
        <Button
          variant="ghost"
          size="sm"
          icon={<ArrowLeft className="w-3.5 h-3.5" />}
          onClick={() => onNavigate('/agents')}
        >
          Back to Registry
        </Button>
        <InlineAlert tone="error">Agent record not found or inaccessible.</InlineAlert>
      </div>
    );
  }

  const agent = agentQuery.data;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="space-y-3">
        <Button
          variant="ghost"
          size="xs"
          icon={<ArrowLeft className="w-3.5 h-3.5" />}
          onClick={() => onNavigate('/agents')}
          className="-ml-2"
        >
          Agent Registry
        </Button>

        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-[22px] leading-7 font-semibold text-[#ECEEF2] tracking-[-0.025em]">
                {agent.name}
              </h1>
              <StatusIndicator status={agent.status} />
            </div>
            <div className="flex items-center gap-3 flex-wrap text-xs text-[#6C7486]">
              <span className="font-mono text-[#9BA3B4]">{agent.kyaId}</span>
              <span>·</span>
              <span className="font-mono">v{agent.version}</span>
              <span>·</span>
              <span className="capitalize">{agent.environment}</span>
              <span>·</span>
              <span>{agent.developerName}</span>
              <span>·</span>
              <RiskIndicator classification={agent.riskClassification} score={agent.riskScore} />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              icon={<ShieldCheck className="w-3.5 h-3.5" />}
              onClick={() => onNavigate('/reviews')}
            >
              Review Workspace
            </Button>
          </div>
        </div>
      </div>

      {/* 9-section horizontal underline navigation */}
      <nav
        aria-label="Agent sections"
        className="border-b border-white/[0.08] overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0"
      >
        <div className="flex items-center gap-1 min-w-max">
          {SECTIONS.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`px-3 py-2.5 text-[12.5px] whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-[#ECEEF2] text-[#ECEEF2] font-medium'
                    : 'border-transparent text-[#6C7486] hover:text-[#9BA3B4]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {notice && (
        <InlineAlert tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </InlineAlert>
      )}

      {section === 'identity' && (
        <IdentitySection
          agent={agent}
          onDeleted={() => onNavigate('/agents')}
          onNotify={notify}
        />
      )}
      {section === 'ownership' && (
        <OwnershipSection
          agent={agent}
          challenges={ownershipQuery.data?.challenges ?? []}
          onNotify={notify}
        />
      )}
      {section === 'capabilities' && <CapabilitiesSection agent={agent} onNotify={notify} />}
      {section === 'permissions' && <PermissionsSection agent={agent} onNotify={notify} />}
      {section === 'evidence' && (
        <EvidenceSection
          agent={agent}
          evidence={ownershipQuery.data?.evidence ?? []}
          onNotify={notify}
        />
      )}
      {section === 'risk' && <RiskAssessmentSection agent={agent} onNotify={notify} />}
      {section === 'credentials' && (
        <CredentialsSection agent={agent} onNavigate={onNavigate} onNotify={notify} />
      )}
      {section === 'monitoring' && <MonitoringSection agent={agent} onNotify={notify} />}
      {section === 'audit' && <AuditHistorySection agent={agent} />}
    </div>
  );
}
