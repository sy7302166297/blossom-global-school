import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface FeedbackState {
  type: 'success' | 'warning' | 'error';
  message: string;
}

interface FeedbackBannerProps {
  feedback: FeedbackState | null;
  onDismiss: () => void;
}

export function FeedbackBanner({ feedback, onDismiss }: FeedbackBannerProps) {
  if (!feedback) return null;
  const isSuccess = feedback.type === 'success';
  const isWarning = feedback.type === 'warning';

  return (
    <div
      role="status"
      className={cn(
        'no-print flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
        isSuccess
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : isWarning
            ? 'border-amber-200 bg-amber-50 text-amber-900'
            : 'border-rose-200 bg-rose-50 text-rose-800'
      )}
    >
      <div className="flex items-start gap-2.5">
        {isSuccess ? (
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
        ) : (
          <AlertCircle
            className={cn(
              'mt-0.5 h-4 w-4 shrink-0',
              isWarning ? 'text-amber-600' : 'text-rose-600'
            )}
            aria-hidden="true"
          />
        )}
        <p className="font-medium leading-snug">{feedback.message}</p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className={cn(
          'rounded-lg p-1 transition-colors',
          isSuccess
            ? 'hover:bg-emerald-100'
            : isWarning
              ? 'hover:bg-amber-100'
              : 'hover:bg-rose-100'
        )}
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
