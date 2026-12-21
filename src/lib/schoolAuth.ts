import type { StudentRow, TeacherRow } from '@/types/database';

export const SCHOOL_LOGIN_DOMAIN = 'blossoms.school';

/**
 * Strips whitespace and hyphens, lowercases, and returns a login-safe ID token.
 * Example: "BGS-2026-001" -> "bgs2026001"
 */
export function normalizeSchoolId(rawId: string): string {
  return rawId.trim().toLowerCase().replace(/[\s-]+/g, '');
}

/**
 * Converts an Admission Number or Employee ID into the school login email.
 * Example: "BGS-2026-001" -> "bgs2026001@blossoms.school"
 */
export function buildSchoolEmailFromId(rawId: string): string {
  const normalized = normalizeSchoolId(rawId);
  if (!normalized) return '';
  return `${normalized}@${SCHOOL_LOGIN_DOMAIN}`;
}

/**
 * Normalizes a smart login input:
 * - If it contains "@", trims and lowercases it as a standard email.
 * - Otherwise, trims, lowercases, removes spaces/hyphens, and appends @blossoms.school.
 */
export function normalizeLoginIdentifier(rawInput: string): string {
  const trimmed = rawInput.trim().toLowerCase();
  if (!trimmed) return '';
  if (trimmed.includes('@')) {
    return trimmed;
  }
  return buildSchoolEmailFromId(trimmed);
}

/**
 * Formats an ISO date string (YYYY-MM-DD) as DDMMYYYY for default passwords.
 * Example: "2014-05-09" -> "09052014"
 */
export function formatDobAsPassword(dateOfBirth: string | null | undefined): string {
  if (!dateOfBirth) return '';
  const match = dateOfBirth.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return '';
  const [, year, month, day] = match;
  return `${day}${month}${year}`;
}

/**
 * Extracts digits from a phone number (returns last 10 digits if longer than 10).
 */
export function normalizePhoneAsPassword(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D+/g, '');
  if (digits.length < 6) return '';
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Extracts a strict 10-digit mobile number (digits only; takes last 10 digits
 * if a country code such as +91 is included). Returns '' if fewer than 10 digits.
 */
export function extractTenDigitPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D+/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

/**
 * Default password for student auto-provisioning:
 * 10-digit student phone first, falling back to father's phone (digits only).
 */
export function getStudentAutoLoginPassword(
  phone: string | null | undefined,
  fatherPhone: string | null | undefined
): string {
  return extractTenDigitPhone(phone) || extractTenDigitPhone(fatherPhone);
}

/**
 * Extracts a readable error message from a Supabase Edge Function invocation error.
 */
export async function extractEdgeFunctionError(
  error: unknown,
  functionName = 'create-school-user'
): Promise<string> {
  if (!error) return 'Failed to invoke server function.';

  if (typeof error === 'object' && error !== null) {
    const errObj = error as {
      name?: string;
      message?: string;
      context?: Response;
    };

    if (errObj.context && typeof errObj.context.json === 'function') {
      try {
        const body = (await errObj.context.clone().json()) as {
          error?: string;
          message?: string;
        };
        if (body?.error) return body.error;
        if (body?.message) return body.message;
      } catch {
        try {
          const text = await errObj.context.clone().text();
          if (text) return text;
        } catch {
          // ignore body parse failure
        }
      }
    }

    const msg = errObj.message || '';
    if (
      errObj.name === 'FunctionsFetchError' ||
      msg.toLowerCase().includes('failed to send a request to the edge function')
    ) {
      return `Could not reach Edge Function "${functionName}". Make sure it is deployed in Supabase.`;
    }
    if (msg) return msg;
  }

  return 'An unexpected error occurred while provisioning the login.';
}

export interface SuggestedPassword {
  password: string;
  source: 'dob' | 'phone' | 'none';
}

export function getFirstValidPhone(
  candidates: Array<string | null | undefined>
): string {
  for (const candidate of candidates) {
    const normalized = normalizePhoneAsPassword(candidate);
    if (normalized) return normalized;
  }
  return '';
}

export function getDefaultStudentPassword(
  student: Pick<
    StudentRow,
    | 'date_of_birth'
    | 'father_phone'
    | 'mother_phone'
    | 'guardian_phone'
    | 'phone'
    | 'emergency_contact_phone'
  >
): SuggestedPassword {
  const dobPwd = formatDobAsPassword(student.date_of_birth);
  if (dobPwd) {
    return { password: dobPwd, source: 'dob' };
  }
  const phonePwd = getFirstValidPhone([
    student.father_phone,
    student.mother_phone,
    student.guardian_phone,
    student.phone,
    student.emergency_contact_phone,
  ]);
  if (phonePwd) {
    return { password: phonePwd, source: 'phone' };
  }
  return { password: '', source: 'none' };
}

export function getDefaultTeacherPassword(
  teacher: Pick<
    TeacherRow,
    'date_of_birth' | 'phone' | 'alternate_phone' | 'emergency_contact_phone'
  >
): SuggestedPassword {
  const dobPwd = formatDobAsPassword(teacher.date_of_birth);
  if (dobPwd) {
    return { password: dobPwd, source: 'dob' };
  }
  const phonePwd = getFirstValidPhone([
    teacher.phone,
    teacher.alternate_phone,
    teacher.emergency_contact_phone,
  ]);
  if (phonePwd) {
    return { password: phonePwd, source: 'phone' };
  }
  return { password: '', source: 'none' };
}

/**
 * Validates that an email string looks valid for Supabase Auth.
 */
export function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
