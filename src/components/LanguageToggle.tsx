import { Globe } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { cn } from '@/lib/cn';

interface LanguageToggleProps {
  variant?: 'default' | 'subtle';
  className?: string;
}

export function LanguageToggle({ variant = 'default', className }: LanguageToggleProps) {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      role="group"
      aria-label="Language switcher"
      className={cn(
        'inline-flex items-center rounded-xl p-1 text-xs font-semibold',
        variant === 'default'
          ? 'border border-slate-200 bg-surface-muted'
          : 'border border-white/20 bg-white/10 text-white',
        className
      )}
    >
      <Globe
        className={cn(
          'ml-1.5 mr-1 h-3.5 w-3.5 shrink-0',
          variant === 'default' ? 'text-navy-500' : 'text-accent-200'
        )}
        aria-hidden="true"
      />
      <button
        type="button"
        onClick={() => setLanguage('en')}
        aria-pressed={language === 'en'}
        className={cn(
          'rounded-lg px-2 py-1 transition-all',
          language === 'en'
            ? variant === 'default'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-navy-900 shadow-sm'
            : variant === 'default'
              ? 'text-navy-600 hover:text-navy-900'
              : 'text-white/80 hover:text-white'
        )}
      >
        EN
      </button>
      <button
        type="button"
        onClick={() => setLanguage('hi')}
        aria-pressed={language === 'hi'}
        className={cn(
          'rounded-lg px-2 py-1 transition-all',
          language === 'hi'
            ? variant === 'default'
              ? 'bg-navy-800 text-white shadow-sm'
              : 'bg-white text-navy-900 shadow-sm'
            : variant === 'default'
              ? 'text-navy-600 hover:text-navy-900'
              : 'text-white/80 hover:text-white'
        )}
      >
        हिं
      </button>
    </div>
  );
}
