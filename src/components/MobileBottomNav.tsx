import { NavLink } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';
import { getMobilePrimaryNavItemsForRole } from '@/lib/navigation';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types';

interface MobileBottomNavProps {
  role: UserRole;
  onOpenMenu: () => void;
}

export function MobileBottomNav({ role, onOpenMenu }: MobileBottomNavProps) {
  const { t } = useLanguage();
  const primaryItems = getMobilePrimaryNavItemsForRole(role);

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 shadow-nav backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto flex max-w-md items-center justify-around">
        {primaryItems.map((item) => {
          const Icon = item.icon;
          const label = t.nav[item.id];
          return (
            <NavLink
              key={item.id}
              to={item.path}
              end={item.path === '/app'}
              className={({ isActive }) =>
                cn(
                  'flex min-w-[60px] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold transition-colors',
                  isActive ? 'text-navy-900' : 'text-slate-500 hover:text-navy-700'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    className={cn(
                      'flex h-7 w-10 items-center justify-center rounded-full transition-colors',
                      isActive ? 'bg-accent-100 text-accent-700' : 'bg-transparent'
                    )}
                  >
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span className="truncate">{label}</span>
                </>
              )}
            </NavLink>
          );
        })}

        <button
          type="button"
          onClick={onOpenMenu}
          className="flex min-w-[60px] flex-col items-center gap-0.5 rounded-xl px-2 py-1.5 text-[10px] font-semibold text-slate-500 transition-colors hover:text-navy-700"
        >
          <span className="flex h-7 w-10 items-center justify-center rounded-full">
            <Menu className="h-[18px] w-[18px]" aria-hidden="true" />
          </span>
          <span>{t.nav.more}</span>
        </button>
      </div>
    </nav>
  );
}
