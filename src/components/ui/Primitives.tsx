import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  X,
} from 'lucide-react';

/**
 * Shared Obsidian Copper Enterprise SaaS UI Primitives.
 * Enforces consistent elevation, hairline borders, typography,
 * accessible focus states, tabular figures, and zero-pill discipline.
 */

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: React.ReactNode;
}

const BUTTON_VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#DFA76E] hover:bg-[#E7B683] active:bg-[#D59A5E] text-[#101715] font-semibold border border-transparent',
  secondary:
    'bg-[#1B2520] hover:bg-[#212E28] text-[#F4F2ED] font-medium border border-[#34443B] hover:border-[#DFA76E]/60',
  ghost:
    'bg-transparent hover:bg-[#212E28] text-[#A9B8B0] hover:text-[#F4F2ED] font-medium border border-transparent',
  danger:
    'bg-[#EF7777]/10 hover:bg-[#EF7777]/18 text-[#EF7777] font-medium border border-[#EF7777]/40',
  success:
    'bg-[#6BC69A] hover:bg-[#7ED1A9] text-[#101715] font-semibold border border-transparent',
};

const BUTTON_SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'min-h-[40px] px-4 py-2 text-xs sm:text-[13px] rounded-xl gap-2',
  lg: 'min-h-[44px] px-5 py-2.5 text-sm rounded-xl gap-2',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  children,
  ...rest
}) => (
  <button
    disabled={disabled || loading}
    className={`inline-flex items-center justify-center whitespace-nowrap shrink-0 transition-colors duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${BUTTON_VARIANT_STYLES[variant]} ${BUTTON_SIZE_STYLES[size]} ${className}`}
    {...rest}
  >
    {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : icon}
    <span>{children}</span>
  </button>
);

export const inputBaseClass =
  'w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#101715] border border-[#34443B] text-sm text-[#F4F2ED] placeholder:text-[#83948A] focus:outline-none focus:border-[#DFA76E] transition-colors duration-150';

export const compactInputClass =
  'w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#101715] border border-[#34443B] text-xs text-[#F4F2ED] placeholder:text-[#83948A] focus:outline-none focus:border-[#DFA76E] transition-colors duration-150';

interface SurfaceProps {
  children: React.ReactNode;
  className?: string;
  padded?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
}

const SURFACE_PADDING: Record<'none' | 'sm' | 'md' | 'lg', string> = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-5 sm:p-6',
};

export const Surface: React.FC<SurfaceProps> = ({
  children,
  className = '',
  padded = true,
  padding,
}) => {
  const padClass = padding ? SURFACE_PADDING[padding] : padded ? 'p-5 sm:p-6' : '';
  return (
    <section
      className={`rounded-2xl border border-[#2B3831] bg-[#1B2520] ${padClass} ${className}`}
    >
      {children}
    </section>
  );
};

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: React.ReactNode;
  actions?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  eyebrow,
  action,
  actions,
}) => {
  const trailing = actions ?? action;
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 pb-5 border-b border-[#2B3831]">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <p className="text-xs font-medium text-[#DFA76E] tracking-wide">{eyebrow}</p>
        )}
        <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#F4F2ED] [text-wrap:balance]">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs sm:text-[13px] text-[#A9B8B0] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {trailing && <div className="flex items-center gap-2 shrink-0">{trailing}</div>}
    </header>
  );
};

export type SemanticTone = 'success' | 'warning' | 'critical' | 'accent' | 'copper' | 'neutral';

interface StatusIndicatorProps {
  tone: SemanticTone;
  label: string;
  showIcon?: boolean;
  className?: string;
}

const TONE_TEXT: Record<SemanticTone, string> = {
  success: 'text-[#6BC69A]',
  warning: 'text-[#E9B66C]',
  critical: 'text-[#EF7777]',
  accent: 'text-[#DFA76E]',
  copper: 'text-[#DFA76E]',
  neutral: 'text-[#A9B8B0]',
};

/**
 * Unboxed semantic status indicator.
 * Always pairs color with explicit text and optional icon for color-blind accessibility.
 */
export const StatusIndicator: React.FC<StatusIndicatorProps> = ({
  tone,
  label,
  showIcon = true,
  className = '',
}) => {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'critical'
        ? AlertCircle
        : tone === 'warning'
          ? AlertTriangle
          : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${TONE_TEXT[tone]} ${className}`}
    >
      {showIcon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
};

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  highlighted?: boolean;
}

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const Avatar: React.FC<AvatarProps> = ({
  name,
  size = 'md',
  highlighted = false,
}) => {
  const dims =
    size === 'sm'
      ? 'w-8 h-8 text-[11px]'
      : size === 'lg'
        ? 'w-11 h-11 text-sm'
        : 'w-9 h-9 text-xs';

  return (
    <div
      aria-hidden="true"
      className={`${dims} rounded-xl shrink-0 flex items-center justify-center font-semibold tracking-tight select-none border ${
        highlighted
          ? 'bg-[#DFA76E]/15 border-[#DFA76E]/45 text-[#DFA76E]'
          : 'bg-[#151E19] border-[#34443B] text-[#F4F2ED]'
      }`}
    >
      {getInitials(name)}
    </div>
  );
};

interface AlertBannerProps {
  tone: 'success' | 'error' | 'critical' | 'warning' | 'info';
  title?: string;
  message?: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({
  tone,
  title,
  message,
  children,
  onDismiss,
}) => {
  const isErr = tone === 'error' || tone === 'critical';
  const styles =
    tone === 'success'
      ? 'border-[#6BC69A]/35 bg-[#6BC69A]/10 text-[#6BC69A]'
      : isErr
        ? 'border-[#EF7777]/40 bg-[#EF7777]/10 text-[#EF7777]'
        : tone === 'warning'
          ? 'border-[#E9B66C]/35 bg-[#E9B66C]/10 text-[#E9B66C]'
          : 'border-[#34443B] bg-[#151E19] text-[#A9B8B0]';

  const Icon =
    tone === 'success'
      ? CheckCircle2
      : isErr
        ? AlertCircle
        : tone === 'warning'
          ? AlertTriangle
          : Info;

  return (
    <div
      role={isErr ? 'alert' : 'status'}
      className={`rounded-xl border px-4 py-3 text-xs flex items-start justify-between gap-3 ${styles}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="leading-relaxed space-y-0.5">
          {title && <p className="font-semibold">{title}</p>}
          {message && <p className={title ? 'text-[#F4F2ED]/90' : ''}>{message}</p>}
          {children}
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="text-current opacity-70 hover:opacity-100 p-0.5 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="px-6 py-10 text-center space-y-3">
    {icon && (
      <div className="w-10 h-10 rounded-xl bg-[#151E19] border border-[#2B3831] text-[#A9B8B0] flex items-center justify-center mx-auto">
        {icon}
      </div>
    )}
    <div className="space-y-1 max-w-md mx-auto">
      <p className="text-sm font-semibold text-[#F4F2ED]">{title}</p>
      <p className="text-xs text-[#A9B8B0] leading-relaxed">{description}</p>
    </div>
    {action && <div className="pt-1 flex justify-center">{action}</div>}
  </div>
);

export const TableLoadingRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="divide-y divide-[#2B3831]">
    {Array.from({ length: rows }).map((_, idx) => (
      <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4">
        <div className="space-y-2 flex-1">
          <div className="h-3.5 w-44 rounded bg-[#212E28] animate-pulse" />
          <div className="h-2.5 w-64 rounded bg-[#151E19] animate-pulse" />
        </div>
        <div className="h-3.5 w-20 rounded bg-[#212E28] animate-pulse" />
      </div>
    ))}
  </div>
);

interface ModalDialogProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: React.ReactNode;
}

export const ModalDialog: React.FC<ModalDialogProps> = ({
  open,
  title,
  subtitle,
  onClose,
  maxWidthClass = 'max-w-xl',
  children,
}) => {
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
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90dvh] rounded-2xl border border-[#34443B] bg-[#1B2520] shadow-2xl flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#2B3831] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 space-y-0.5">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#F4F2ED]">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[#A9B8B0] leading-relaxed">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[#A9B8B0] hover:text-[#F4F2ED] hover:bg-[#212E28] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
};

interface SlideDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  widthClass?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const SlideDrawer: React.FC<SlideDrawerProps> = ({
  open,
  title,
  subtitle,
  onClose,
  widthClass = 'max-w-xl',
  footer,
  children,
}) => {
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
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
    >
      <div
        className={`w-full ${widthClass} h-dvh bg-[#1B2520] border-l border-[#34443B] flex flex-col shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#2B3831] flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[#F4F2ED] truncate">{title}</h2>
            {subtitle && (
              <p className="text-xs text-[#A9B8B0] mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#A9B8B0] hover:text-[#F4F2ED] hover:bg-[#212E28] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && (
          <div className="px-6 py-4 border-t border-[#2B3831] bg-[#151E19]/60 flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
