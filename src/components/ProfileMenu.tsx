import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LayoutDashboard, LogOut, Settings, ShieldCheck, User } from 'lucide-react';
import { Avatar } from '@/components/ui/Avatar';
import { useLanguage } from '@/i18n/LanguageContext';
import { ROLE_META, type UserProfile } from '@/types';
import { cn } from '@/lib/cn';

interface ProfileMenuProps {
  user: UserProfile;
  onSignOut: () => Promise<void>;
}

export function ProfileMenu({ user, onSignOut }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { language, t } = useLanguage();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const roleMeta = ROLE_META[user.role];

  const handleSignOut = async () => {
    setIsSigningOut(true);
    try {
      await onSignOut();
      setOpen(false);
      navigate('/login', { replace: true });
    } finally {
      setIsSigningOut(false);
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-1.5 pr-2.5 transition-colors hover:border-accent-300 hover:bg-accent-50/40"
      >
        <Avatar
          src={user.avatarUrl}
          name={user.fullName}
          initials={user.avatarInitials}
          size="sm"
          toneClass="bg-navy-800 text-white"
        />
        <div className="hidden text-left sm:block">
          <p className="max-w-[120px] truncate text-xs font-semibold leading-tight text-navy-900">
            {user.fullName}
          </p>
          <p className="text-[11px] leading-tight text-navy-500">
            {language === 'hi' ? roleMeta.labelHi : roleMeta.labelEn}
          </p>
        </div>
        <ChevronDown
          className={cn(
            'hidden h-4 w-4 text-navy-400 transition-transform sm:block',
            open && 'rotate-180'
          )}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-64 origin-top-right rounded-2xl border border-slate-200 bg-white p-2 shadow-card-hover"
        >
          <div className="border-b border-slate-100 px-3 pb-3 pt-2">
            <p className="text-sm font-semibold text-navy-900">{user.fullName}</p>
            <p className="truncate text-xs text-slate-500">{user.email}</p>
            <span
              className={cn(
                'mt-2 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold',
                roleMeta.badgeClass
              )}
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {language === 'hi' ? roleMeta.labelHi : roleMeta.labelEn}
            </span>
          </div>

          <div className="pt-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                navigate('/app/settings');
              }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-navy-700 transition-colors hover:bg-slate-50"
            >
              <User className="h-4 w-4 text-navy-400" aria-hidden="true" />
              {t.header.profile}
            </button>
            {user.role === 'super_admin' || user.role === 'school_admin' ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate('/app/settings');
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-navy-700 transition-colors hover:bg-slate-50"
              >
                <Settings className="h-4 w-4 text-navy-400" aria-hidden="true" />
                {t.header.accountSettings}
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate('/app');
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium text-navy-700 transition-colors hover:bg-slate-50"
              >
                <LayoutDashboard className="h-4 w-4 text-navy-400" aria-hidden="true" />
                {t.nav.dashboard}
              </button>
            )}
            <button
              type="button"
              role="menuitem"
              disabled={isSigningOut}
              onClick={() => void handleSignOut()}
              className="mt-1 flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-50 disabled:opacity-60"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              {isSigningOut
                ? language === 'hi'
                  ? 'साइन आउट हो रहा है...'
                  : 'Signing out...'
                : t.header.signOut}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
