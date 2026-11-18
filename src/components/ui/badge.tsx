import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  readonly variant?: 'brand' | 'secondary' | 'neutral';
}

export function Badge({ className, variant = 'brand', children, ...props }: BadgeProps) {
  const variantClasses: Record<NonNullable<BadgeProps['variant']>, string> = {
    brand: 'bg-brand-primary/15 text-brand-primary border-brand-primary/30',
    secondary: 'bg-brand-secondary/15 text-brand-secondary border-brand-secondary/30',
    neutral: 'bg-elevated text-muted border-subtle',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-wide',
        variantClasses[variant],
        className,
      )}
      {...props}
    >
      {children}
    </span>
  );
}
