import { Check, Minus, X } from 'lucide-react';
import { formatRiskLabel, formatStatusLabel } from '../../lib/format';

const STATUS_DOT: Record<string, string> = {
  verified: '#2FBE7A',
  active: '#2FBE7A',
  intact: '#2FBE7A',
  verified_with_restrictions: '#E0A23A',
  pending_verification: '#E0A23A',
  pending: '#E0A23A',
  under_review: '#4E82F0',
  draft: '#8A93A6',
  expired: '#EB7B3E',
  suspended: '#EB7B3E',
  rejected: '#E35656',
  revoked: '#E35656',
  failed: '#E35656',
  not_found: '#E35656',
};

const STATUS_TEXT: Record<string, string> = {
  verified: 'text-[#5FD99D]',
  active: 'text-[#5FD99D]',
  intact: 'text-[#5FD99D]',
  verified_with_restrictions: 'text-[#EAB962]',
  pending_verification: 'text-[#EAB962]',
  pending: 'text-[#EAB962]',
  under_review: 'text-[#7AA2F7]',
  draft: 'text-[#9BA3B4]',
  expired: 'text-[#F09A6A]',
  suspended: 'text-[#F09A6A]',
  rejected: 'text-[#F08080]',
  revoked: 'text-[#F08080]',
  failed: 'text-[#F08080]',
  not_found: 'text-[#F08080]',
};

export function StatusIndicator({ status, label }: { status: string; label?: string }) {
  const dot = STATUS_DOT[status] ?? '#8A93A6';
  const text = STATUS_TEXT[status] ?? 'text-[#9BA3B4]';
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${text}`}>
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: dot }}
        aria-hidden="true"
      />
      {label ?? formatStatusLabel(status)}
    </span>
  );
}

const RISK_META: Record<string, { color: string; text: string; bar: string }> = {
  low: { color: '#2FBE7A', text: 'text-[#5FD99D]', bar: 'bg-[#2FBE7A]' },
  moderate: { color: '#E0A23A', text: 'text-[#EAB962]', bar: 'bg-[#E0A23A]' },
  high: { color: '#EB7B3E', text: 'text-[#F09A6A]', bar: 'bg-[#EB7B3E]' },
  critical: { color: '#E35656', text: 'text-[#F08080]', bar: 'bg-[#E35656]' },
};

export function RiskIndicator({
  classification,
  score,
  showBar = false,
}: {
  classification: string;
  score?: number;
  showBar?: boolean;
}) {
  const meta = RISK_META[classification] ?? RISK_META.moderate;
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      {showBar && typeof score === 'number' && (
        <span className="w-10 h-1 bg-white/[0.07] rounded-full overflow-hidden shrink-0 hidden sm:inline-block">
          <span
            className={`block h-full ${meta.bar}`}
            style={{ width: `${Math.min(100, Math.max(4, score))}%` }}
          />
        </span>
      )}
      <span className={`text-xs font-medium ${meta.text}`}>
        {formatRiskLabel(classification)}
      </span>
      {typeof score === 'number' && (
        <span className="font-mono text-[11px] text-[#6C7486] tabular-nums">{score}</span>
      )}
    </span>
  );
}

export function SeverityMark({ severity }: { severity: string }) {
  const meta = RISK_META[severity] ?? RISK_META.moderate;
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] whitespace-nowrap ${meta.text}`}
    >
      <span className="w-1.5 h-1.5 shrink-0" style={{ backgroundColor: meta.color }} aria-hidden="true" />
      {severity}
    </span>
  );
}

export function VerifyMark({ ok, neutral = false }: { ok: boolean; neutral?: boolean }) {
  if (neutral) {
    return (
      <span className="inline-flex items-center justify-center w-4 h-4 text-[#6C7486]" aria-label="Not applicable">
        <Minus className="w-3.5 h-3.5" />
      </span>
    );
  }
  return ok ? (
    <span className="inline-flex items-center justify-center w-4 h-4 text-[#2FBE7A]" aria-label="Passed">
      <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
    </span>
  ) : (
    <span className="inline-flex items-center justify-center w-4 h-4 text-[#E35656]" aria-label="Failed">
      <X className="w-3.5 h-3.5" strokeWidth={2.5} />
    </span>
  );
}
