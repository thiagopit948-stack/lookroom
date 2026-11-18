import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly hasError?: boolean;
}

export function Input({ className, hasError = false, ...props }: InputProps) {
  return (
    <input
      aria-invalid={hasError || undefined}
      className={cn(
        'w-full rounded-xl border bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60',
        hasError
          ? 'border-red-500 focus-visible:outline-red-500'
          : 'border-subtle hover:border-brand-secondary/40',
        className,
      )}
      {...props}
    />
  );
}
