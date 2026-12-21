import { cn } from '@/lib/cn';

type BadgeTone = 'emerald' | 'amber' | 'rose' | 'sky' | 'navy' | 'slate';

const TONE_CLASSES: Record<BadgeTone, string> = {
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200/70',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200/70',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200/70',
  sky: 'bg-accent-50 text-accent-700 ring-accent-200/70',
  navy: 'bg-navy-50 text-navy-800 ring-navy-200/70',
  slate: 'bg-slate-100 text-slate-600 ring-slate-200/70',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  className?: string;
}

export function StatusBadge({ label, tone = 'slate', className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap',
        TONE_CLASSES[tone],
        className
      )}
    >
      {label}
    </span>
  );
}
