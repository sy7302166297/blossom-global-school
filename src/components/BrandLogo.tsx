import { cn } from '@/lib/cn';

interface BrandLogoProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
  subtitle?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-9 w-9 p-0.5',
  md: 'h-10 w-10 p-0.5',
  lg: 'h-20 w-20 p-1',
};

export function BrandLogo({
  variant = 'dark',
  compact = false,
  subtitle,
  size = 'md',
  className,
}: BrandLogoProps) {
  const isLight = variant === 'light';

  return (
    <div className={cn('flex items-center gap-3', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-sm',
          isLight
            ? 'ring-2 ring-white/40'
            : 'ring-1 ring-slate-200',
          SIZE_CLASSES[size]
        )}
      >
        <img
          src="/images/school-logo.jpeg"
          alt="The Blossoms Global School logo"
          className="h-full w-full rounded-full object-contain"
        />
      </div>

      {!compact && (
        <div className="min-w-0">
          <p
            className={cn(
              'truncate font-display text-sm font-bold leading-tight tracking-tight',
              isLight ? 'text-white' : 'text-navy-900'
            )}
          >
            The Blossoms
          </p>
          <p
            className={cn(
              'truncate text-[11px] font-medium leading-tight',
              isLight ? 'text-accent-200' : 'text-navy-500'
            )}
          >
            {subtitle ?? 'Global School'}
          </p>
        </div>
      )}
    </div>
  );
}
