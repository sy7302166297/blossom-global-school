import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-surface-muted/60 px-6 text-center',
        compact ? 'py-8' : 'py-14',
        className
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-navy-600 shadow-sm ring-1 ring-slate-200/80">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </div>
      <h4 className="mt-4 font-display text-sm font-bold text-navy-900 sm:text-base">
        {title}
      </h4>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500 sm:text-sm">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
