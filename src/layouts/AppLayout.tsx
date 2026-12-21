import { useMemo, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from '@/components/Sidebar';
import { TopNavbar } from '@/components/TopNavbar';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/i18n/LanguageContext';
import { NAV_ITEMS } from '@/lib/navigation';
import { cn } from '@/lib/cn';
import type { UserProfile } from '@/types';

export interface AppOutletContext {
  user: UserProfile;
}

export function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { profile, signOut } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  const pageTitle = useMemo(() => {
    const exactMatch = NAV_ITEMS.find((item) => item.path === location.pathname);
    if (exactMatch) return t.nav[exactMatch.id];
    const prefixMatch = NAV_ITEMS.find(
      (item) => item.path !== '/app' && location.pathname.startsWith(item.path)
    );
    return prefixMatch ? t.nav[prefixMatch.id] : t.nav.dashboard;
  }, [location.pathname, t.nav]);

  // ProtectedRoute guarantees profile is loaded before AppLayout mounts
  if (!profile) {
    return null;
  }

  return (
    <div className="min-h-screen bg-surface-muted text-navy-900">
      <Sidebar
        role={profile.role}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div
        className={cn(
          'flex min-h-screen flex-col transition-all duration-200',
          sidebarCollapsed ? 'lg:pl-20' : 'lg:pl-64'
        )}
      >
        <TopNavbar
          pageTitle={pageTitle}
          user={profile}
          onSignOut={signOut}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-[calc(5.75rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 lg:pb-10">
          <Outlet context={{ user: profile } satisfies AppOutletContext} />
        </main>
      </div>

      <MobileBottomNav role={profile.role} onOpenMenu={() => setMobileMenuOpen(true)} />
    </div>
  );
}
