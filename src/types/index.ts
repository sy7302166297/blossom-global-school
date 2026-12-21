export type UserRole =
  | 'super_admin'
  | 'school_admin'
  | 'teacher'
  | 'student';

export type Language = 'en' | 'hi';

export interface UserProfile {
  id: string;
  schoolId?: string | null;
  fullName: string;
  email: string;
  phone?: string | null;
  role: UserRole;
  designation?: string | null;
  avatarUrl?: string | null;
  preferredLanguage?: Language;
  isActive?: boolean;
  avatarInitials: string;
}

export interface RoleMeta {
  value: UserRole;
  labelEn: string;
  labelHi: string;
  badgeClass: string;
}

export const ROLE_META: Record<UserRole, RoleMeta> = {
  super_admin: {
    value: 'super_admin',
    labelEn: 'Super Admin',
    labelHi: 'सुपर एडमिन',
    badgeClass: 'bg-navy-800 text-white',
  },
  school_admin: {
    value: 'school_admin',
    labelEn: 'School Admin',
    labelHi: 'स्कूल एडमिन',
    badgeClass: 'bg-navy-100 text-navy-800',
  },
  teacher: {
    value: 'teacher',
    labelEn: 'Teacher',
    labelHi: 'शिक्षक',
    badgeClass: 'bg-accent-100 text-accent-700',
  },
  student: {
    value: 'student',
    labelEn: 'Student',
    labelHi: 'छात्र',
    badgeClass: 'bg-emerald-50 text-emerald-700',
  },
};
