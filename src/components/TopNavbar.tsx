import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Menu, Search } from 'lucide-react';
import { LanguageToggle } from '@/components/LanguageToggle';
import { ProfileMenu } from '@/components/ProfileMenu';
import { useLanguage } from '@/i18n/LanguageContext';
import { translations } from '@/i18n';
import { getNavItemsForRole } from '@/lib/navigation';
import type { UserProfile } from '@/types';

interface TopNavbarProps {
  pageTitle: string;
  user: UserProfile;
  onSignOut: () => Promise<void>;
  onOpenMobileMenu: () => void;
}

export function TopNavbar({
  pageTitle,
  user,
  onSignOut,
  onOpenMobileMenu,
}: TopNavbarProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const roleNavItems = useMemo(() => getNavItemsForRole(user.role), [user.role]);

  const matchedNavItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return roleNavItems.slice(0, 6);
    return roleNavItems.filter((item) => {
      const enLabel = translations.en.nav[item.id].toLowerCase();
      const hiLabel = translations.hi.nav[item.id].toLowerCase();
      return (
        enLabel.includes(q) ||
        hiLabel.includes(q) ||
        item.id.toLowerCase().includes(q) ||
        item.path.toLowerCase().includes(q)
      );
    });
  }, [roleNavItems, searchQuery]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        setSearchOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectNav = (path: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    navigate(path);
  };

  return (
    <header className="no-print sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/95 px-4 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-700 transition-colors hover:bg-slate-50 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-0.5 shadow-sm ring-1 ring-slate-200 lg:hidden">
            <img
              src="/images/school-logo.jpeg"
              alt="The Blossoms Global School logo"
              className="h-full w-full rounded-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-bold tracking-tight text-navy-900 sm:text-lg">
              {pageTitle}
            </h1>
            <p className="hidden truncate text-[11px] font-medium text-slate-500 sm:block">
              {t.brand.name}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Module Jump Search */}
      <div ref={searchRef} className="relative hidden max-w-sm flex-1 md:block lg:max-w-md">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onFocus={() => setSearchOpen(true)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setSearchOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setSearchOpen(false);
              } else if (e.key === 'Enter' && matchedNavItems.length > 0) {
                e.preventDefault();
                handleSelectNav(matchedNavItems[0].path);
              }
            }}
            placeholder={t.header.searchPlaceholder}
            aria-label={t.header.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-surface-muted py-2 pl-9 pr-3 text-sm text-navy-900 placeholder:text-slate-400 transition-colors focus:border-accent-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent-500/20"
          />
        </div>

        {searchOpen && (
          <div
            role="listbox"
            className="absolute inset-x-0 z-50 mt-2 max-h-72 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-card-hover"
          >
            {matchedNavItems.length === 0 ? (
              <p className="px-3 py-2.5 text-xs text-slate-500">{t.header.noSearchResults}</p>
            ) : (
              matchedNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={false}
                    onClick={() => handleSelectNav(item.path)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-navy-800 transition-colors hover:bg-accent-50/60 hover:text-navy-900"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                    <span className="truncate">{t.nav[item.id]}</span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <LanguageToggle />

        <button
          type="button"
          onClick={() => navigate('/app/announcements')}
          aria-label={t.header.notifications}
          title={t.nav.announcements}
          className="relative flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-700 transition-colors hover:border-accent-300 hover:bg-accent-50/40"
        >
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
          <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-accent-500 ring-2 ring-white" />
        </button>

        <ProfileMenu user={user} onSignOut={onSignOut} />
      </div>
    </header>
  );
}
