import type { HTMLAttributes } from 'react';
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

export type AlertVariant = 'info' | 'success' | 'warning' | 'error';

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  readonly variant?: AlertVariant;
  readonly title?: string;
}

const variantStyles: Record<AlertVariant, string> = {
  info: 'border-brand-secondary/35 bg-brand-secondary/10 text-foreground',
  success: 'border-emerald-500/35 bg-emerald-500/10 text-foreground',
  warning: 'border-amber-500/40 bg-amber-500/10 text-foreground',
  error: 'border-red-500/40 bg-red-500/10 text-foreground',
};

export function Alert({
  variant = 'info',
  title,
  className,
  children,
  ...props
}: AlertProps) {
  const Icon =
    variant === 'success'
      ? CheckCircle2
      : variant === 'warning'
        ? ShieldAlert
        : variant === 'error'
          ? AlertCircle
          : Info;

  const ariaRole = variant === 'error' || variant === 'warning' ? 'alert' : 'status';

  return (
    <div
      role={ariaRole}
      className={cn(
        'flex items-start gap-3 rounded-xl border p-3.5 text-xs leading-relaxed',
        variantStyles[variant],
        className,
      )}
      {...props}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="space-y-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        <div>{children}</div>
      </div>
    </div>
  );
}
