import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { useLanguage } from '@/i18n/LanguageContext';
import { getNavItemsForRole } from '@/lib/navigation';
import { cn } from '@/lib/cn';
import type { UserRole } from '@/types';

interface SidebarProps {
  role: UserRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  role,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { t } = useLanguage();
  const navItems = getNavItemsForRole(role);

  const renderLinks = (isCollapsed: boolean, onLinkClick?: () => void) => (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
      {navItems.map((item) => {
        const Icon = item.icon;
        const label = t.nav[item.id];
        return (
          <NavLink
            key={item.id}
            to={item.path}
            end={item.path === '/app'}
            onClick={onLinkClick}
            title={isCollapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all',
                isActive
                  ? 'bg-accent-50 text-navy-900 shadow-sm ring-1 ring-accent-200/80'
                  : 'text-slate-600 hover:bg-slate-50 hover:text-navy-900',
                isCollapsed && 'justify-center px-2'
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon
                  className={cn(
                    'h-[18px] w-[18px] shrink-0 transition-colors',
                    isActive ? 'text-accent-600' : 'text-slate-400 group-hover:text-navy-700'
                  )}
                  aria-hidden="true"
                />
                {!isCollapsed && <span className="truncate">{label}</span>}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          'hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col lg:border-r lg:border-slate-200/80 lg:bg-white lg:transition-all lg:duration-200',
          collapsed ? 'lg:w-20' : 'lg:w-64'
        )}
      >
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-slate-100 px-4',
            collapsed ? 'justify-center' : 'justify-between'
          )}
        >
          <BrandLogo compact={collapsed} subtitle="Global School" />
        </div>

        {renderLinks(collapsed)}

        <div className="border-t border-slate-100 p-3">
          {!collapsed && (
            <div className="mb-3 rounded-xl bg-navy-50/70 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-navy-700">
                {t.header.phaseBadge}
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-navy-500">
                {t.brand.motto}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t.header.expandSidebar : t.header.collapseSidebar}
            className={cn(
              'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900',
              collapsed && 'justify-center px-0'
            )}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
                <span>{t.header.collapseSidebar}</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-navy-950/40 backdrop-blur-[2px] lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Mobile Slide-Over Drawer */}
      <aside
        aria-label="Mobile navigation drawer"
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[82vw] flex-col bg-white shadow-2xl transition-transform duration-200 ease-out lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4">
          <BrandLogo subtitle="Global School" />
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-navy-900"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {renderLinks(false, onCloseMobile)}

        <div className="border-t border-slate-100 p-4">
          <div className="rounded-xl bg-navy-50/70 p-3">
            <p className="text-xs font-semibold text-navy-800">{t.header.phaseBadge}</p>
            <p className="mt-0.5 text-[11px] text-navy-500">{t.brand.motto}</p>
          </div>
        </div>
      </aside>
    </>
  );
}
