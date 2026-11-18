import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

export function SurfaceCard({ className, children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-subtle bg-surface p-6 shadow-sm transition-colors duration-200',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
