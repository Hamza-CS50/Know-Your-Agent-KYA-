import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'verify';
export type ButtonSize = 'xs' | 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#ECEEF2] text-[#0A0B0E] hover:bg-white border border-transparent font-semibold disabled:opacity-45',
  secondary:
    'bg-[#14171D] text-[#ECEEF2] hover:bg-[#1C212B] border border-white/[0.11] hover:border-white/[0.2] font-medium disabled:opacity-45',
  ghost:
    'bg-transparent text-[#9BA3B4] hover:text-[#ECEEF2] hover:bg-white/[0.05] border border-transparent font-medium disabled:opacity-45',
  danger:
    'bg-[#E35656]/12 text-[#F28B8B] hover:bg-[#E35656]/20 border border-[#E35656]/30 font-medium disabled:opacity-45',
  verify:
    'bg-[#2FBE7A]/12 text-[#5FD99D] hover:bg-[#2FBE7A]/20 border border-[#2FBE7A]/30 font-medium disabled:opacity-45',
};

const sizeClasses: Record<ButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] gap-1.5 rounded-[5px]',
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-md',
  md: 'h-9 px-4 text-[13px] gap-2 rounded-md',
};

export function Button({
  variant = 'secondary',
  size = 'sm',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" /> : icon}
      {children}
    </button>
  );
}
