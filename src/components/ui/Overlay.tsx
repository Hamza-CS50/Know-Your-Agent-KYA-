import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  widthClass = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  widthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        className="fixed inset-0 bg-black/65 backdrop-blur-[1px] cursor-default"
        onClick={onClose}
        aria-label="Close inspector"
      />
      <aside
        className={`relative z-10 w-full ${widthClass} bg-[#0F1115] border-l border-white/[0.1] h-full flex flex-col shadow-2xl`}
      >
        <header className="flex items-start justify-between gap-4 px-5 py-4 border-b border-white/[0.08] shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#ECEEF2] truncate">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 font-mono text-[11px] text-[#6C7486] truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded text-[#6C7486] hover:text-[#ECEEF2] hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label="Close drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-5 space-y-5">{children}</div>
      </aside>
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        className="fixed inset-0 bg-black/70 backdrop-blur-[1px] cursor-default"
        onClick={onClose}
        aria-label="Close dialog"
      />
      <div className="relative z-10 w-full max-w-md bg-[#0F1115] border border-white/[0.12] rounded-lg shadow-2xl overflow-hidden">
        <header className="flex items-start justify-between gap-3 px-5 py-4 border-b border-white/[0.08]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#ECEEF2]">{title}</h2>
            {description && <p className="text-xs text-[#9BA3B4] mt-1 leading-relaxed">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-[#6C7486] hover:text-[#ECEEF2] hover:bg-white/[0.06] cursor-pointer shrink-0"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        {children && <div className="px-5 py-4 space-y-3">{children}</div>}
        {footer && (
          <footer className="flex items-center justify-end gap-2 px-5 py-3 border-t border-white/[0.08] bg-[#0B0D10]">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
