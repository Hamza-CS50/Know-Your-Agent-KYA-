import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export function PageHeader({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-white/[0.07]">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#6C7486]">
            {eyebrow}
          </div>
        )}
        <h1 className="text-[22px] leading-7 font-semibold text-[#ECEEF2] tracking-[-0.025em]">
          {title}
        </h1>
        {description && (
          <p className="text-[13px] leading-5 text-[#9BA3B4] max-w-2xl">{description}</p>
        )}
      </div>
      {actions && (
        <div className="flex items-center gap-2 shrink-0 flex-wrap sm:flex-nowrap">{actions}</div>
      )}
    </div>
  );
}

export function SectionSurface({
  title,
  description,
  actions,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`bg-[#0F1115] border border-white/[0.08] rounded-lg min-w-0 overflow-hidden ${className}`}
    >
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.07] min-w-0">
          <div className="min-w-0">
            {title && (
              <h2 className="text-[13px] font-semibold text-[#ECEEF2] leading-5 truncate">
                {title}
              </h2>
            )}
            {description && (
              <p className="text-[11px] text-[#6C7486] leading-4 mt-0.5 truncate">{description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? 'min-w-0' : 'p-4 min-w-0'}>{children}</div>
    </section>
  );
}

export function KeyValueGrid({
  items,
  columns = 2,
}: {
  items: Array<{ label: string; value: React.ReactNode; mono?: boolean }>;
  columns?: 2 | 3 | 4;
}) {
  const cols =
    columns === 4
      ? 'grid-cols-2 lg:grid-cols-4'
      : columns === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';
  return (
    <dl className={`grid ${cols} gap-x-6 gap-y-4`}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-[11px] font-medium text-[#6C7486] uppercase tracking-[0.04em]">
            {item.label}
          </dt>
          <dd
            className={`mt-1 text-[13px] text-[#ECEEF2] break-words ${
              item.mono ? 'font-mono text-xs tabular-nums' : ''
            }`}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function InlineAlert({
  tone,
  children,
  onDismiss,
}: {
  tone: 'success' | 'error' | 'warning' | 'info';
  children: React.ReactNode;
  onDismiss?: () => void;
}) {
  const styles = {
    success: {
      wrap: 'bg-[#2FBE7A]/[0.07] border-[#2FBE7A]/25 text-[#8BE6B8]',
      icon: <CheckCircle2 className="w-4 h-4 text-[#2FBE7A] shrink-0 mt-0.5" />,
    },
    error: {
      wrap: 'bg-[#E35656]/[0.08] border-[#E35656]/25 text-[#F6A5A5]',
      icon: <AlertCircle className="w-4 h-4 text-[#E35656] shrink-0 mt-0.5" />,
    },
    warning: {
      wrap: 'bg-[#E0A23A]/[0.08] border-[#E0A23A]/25 text-[#F2CA85]',
      icon: <AlertTriangle className="w-4 h-4 text-[#E0A23A] shrink-0 mt-0.5" />,
    },
    info: {
      wrap: 'bg-[#4E82F0]/[0.08] border-[#4E82F0]/25 text-[#A5C1FA]',
      icon: <Info className="w-4 h-4 text-[#4E82F0] shrink-0 mt-0.5" />,
    },
  }[tone];

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 px-3.5 py-2.5 border rounded-md text-xs leading-5 ${styles.wrap}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        {styles.icon}
        <div className="min-w-0 break-words">{children}</div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-current opacity-60 hover:opacity-100 text-xs shrink-0 cursor-pointer"
        >
          Dismiss
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  actions,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-10 h-10 rounded-md bg-white/[0.04] border border-white/[0.08] flex items-center justify-center text-[#9BA3B4] mb-3.5">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-[#ECEEF2]">{title}</h3>
      <p className="text-xs text-[#9BA3B4] max-w-md mt-1 leading-relaxed">{description}</p>
      {actions && <div className="mt-5 flex items-center gap-2.5 flex-wrap justify-center">{actions}</div>}
    </div>
  );
}
