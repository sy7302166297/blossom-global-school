import {
  LayoutDashboard,
  GraduationCap,
  Users,
  BookOpen,
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  CreditCard,
  Megaphone,
  CalendarClock,
  CalendarOff,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import type { TranslationDictionary } from '@/i18n';
import type { UserRole } from '@/types';

export interface NavItemConfig {
  id: keyof TranslationDictionary['nav'];
  path: string;
  icon: LucideIcon;
  roles: UserRole[];
  phase: string;
  mobilePrimary?: boolean;
}

const ALL_ROLES: UserRole[] = ['super_admin', 'school_admin', 'teacher', 'student'];

export const NAV_ITEMS: NavItemConfig[] = [
  {
    id: 'dashboard',
    path: '/app',
    icon: LayoutDashboard,
    roles: ALL_ROLES,
    phase: 'Live',
    mobilePrimary: true,
  },
  {
    id: 'students',
    path: '/app/students',
    icon: GraduationCap,
    roles: ['super_admin', 'school_admin', 'teacher'],
    phase: 'Live',
  },
  {
    id: 'staff',
    path: '/app/staff',
    icon: Users,
    roles: ['super_admin', 'school_admin'],
    phase: 'Live',
  },
  {
    id: 'academics',
    path: '/app/academics',
    icon: BookOpen,
    roles: ALL_ROLES,
    phase: 'Live',
    mobilePrimary: true,
  },
  {
    id: 'attendance',
    path: '/app/attendance',
    icon: CalendarCheck,
    roles: ALL_ROLES,
    phase: 'Live',
    mobilePrimary: true,
  },
  {
    id: 'homework',
    path: '/app/homework',
    icon: ClipboardList,
    roles: ALL_ROLES,
    phase: 'Live',
  },
  {
    id: 'exams',
    path: '/app/exams',
    icon: FileSpreadsheet,
    roles: ALL_ROLES,
    phase: 'Live',
  },
  {
    id: 'fees',
    path: '/app/fees',
    icon: CreditCard,
    roles: ['super_admin', 'school_admin', 'student'],
    phase: 'Live',
    mobilePrimary: true,
  },
  {
    id: 'timetables',
    path: '/app/timetables',
    icon: CalendarClock,
    roles: ALL_ROLES,
    phase: 'Live',
    mobilePrimary: true,
  },
  {
    id: 'announcements',
    path: '/app/announcements',
    icon: Megaphone,
    roles: ALL_ROLES,
    phase: 'Live',
  },
  {
    id: 'leaves',
    path: '/app/leaves',
    icon: CalendarOff,
    roles: ALL_ROLES,
    phase: 'Live',
  },
  {
    id: 'settings',
    path: '/app/settings',
    icon: Settings,
    roles: ['super_admin', 'school_admin'],
    phase: 'Live',
  },
];

const MOBILE_PRIMARY_BY_ROLE: Record<UserRole, Array<NavItemConfig['id']>> = {
  super_admin: ['dashboard', 'academics', 'attendance', 'fees'],
  school_admin: ['dashboard', 'academics', 'attendance', 'fees'],
  teacher: ['dashboard', 'students', 'attendance', 'timetables'],
  student: ['dashboard', 'attendance', 'fees', 'timetables'],
};

export function getNavItemsForRole(role: UserRole): NavItemConfig[] {
  return NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function getMobilePrimaryNavItemsForRole(role: UserRole): NavItemConfig[] {
  const allowed = getNavItemsForRole(role);
  const preferredIds = MOBILE_PRIMARY_BY_ROLE[role];
  const preferred = preferredIds
    .map((id) => allowed.find((item) => item.id === id))
    .filter((item): item is NavItemConfig => Boolean(item));
  if (preferred.length > 0) return preferred.slice(0, 4);
  return allowed.filter((item) => item.mobilePrimary).slice(0, 4);
}

export function getHomePathForRole(_role?: UserRole | null): string {
  return '/app';
}

export function canRoleAccessPath(role: UserRole, pathname: string): boolean {
  const cleanPath = pathname.split('?')[0].split('#')[0];
  if (cleanPath === '/app' || cleanPath === '/app/' || cleanPath === '/app/dashboard') {
    return true;
  }
  if (cleanPath.startsWith('/app/activity-logs')) {
    return role === 'super_admin' || role === 'school_admin';
  }
  const exact = NAV_ITEMS.find((item) => item.path === cleanPath);
  if (exact) return exact.roles.includes(role);
  const prefix = NAV_ITEMS.find(
    (item) => item.path !== '/app' && cleanPath.startsWith(`${item.path}/`)
  );
  if (prefix) return prefix.roles.includes(role);
  return false;
}
