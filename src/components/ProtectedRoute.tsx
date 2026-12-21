import type { ReactNode } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { getHomePathForRole } from '@/lib/navigation';
import type { UserRole } from '@/types';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { session, authUser, profile, role, isLoading, error, refreshProfile, signOut } =
    useAuth();
  const { language } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-surface-muted px-4 text-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white shadow-card ring-1 ring-slate-200/80">
          <Loader2 className="h-7 w-7 animate-spin text-navy-800" aria-hidden="true" />
        </div>
        <p className="mt-4 font-display text-sm font-semibold text-navy-900">
          {language === 'hi' ? 'सत्र सत्यापित हो रहा है...' : 'Verifying your session...'}
        </p>
        <p className="mt-1 text-xs text-slate-500">The Blossoms Global School</p>
      </div>
    );
  }

  if (!session || !authUser) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (!profile || !role) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-surface-muted px-4 py-10">
        <div className="school-card w-full max-w-md p-6 text-center sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="mt-4 font-display text-lg font-bold text-navy-900">
            {language === 'hi' ? 'प्रोफ़ाइल लोड नहीं हो सकी' : 'Profile Unavailable'}
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
            {error ??
              (language === 'hi'
                ? 'आपके खाते के लिए कोई सक्रिय स्कूल प्रोफ़ाइल नहीं मिली।'
                : 'No active school profile was found for your account. Please contact your administrator.')}
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="btn-secondary"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'पुनः प्रयास करें' : 'Retry'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void signOut().then(() => navigate('/login', { replace: true }));
              }}
              className="btn-primary bg-rose-600 hover:bg-rose-700"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>{language === 'hi' ? 'साइन आउट' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    return <Navigate to={getHomePathForRole(role)} replace />;
  }

  return <>{children}</>;
}
