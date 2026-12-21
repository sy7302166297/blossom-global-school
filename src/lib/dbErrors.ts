export interface PostgrestLikeError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

export function formatDbError(error: unknown, fallback = 'An unexpected error occurred.'): string {
  if (!error) return fallback;

  if (typeof error === 'string') return error;

  const err = error as PostgrestLikeError;
  const code = err.code ?? '';
  const msg = err.message ?? '';

  if (code === '23505') {
    if (msg.includes('uq_students_school_admission_number')) {
      return 'A student with this admission number already exists.';
    }
    if (msg.includes('idx_students_unique_roll_per_section')) {
      return 'This roll number is already assigned to another student in the same section and session.';
    }
    if (msg.includes('uq_teachers_school_employee_code')) {
      return 'A staff member with this employee code already exists.';
    }
    if (msg.includes('uq_subjects_school_code')) {
      return 'A subject with this code already exists.';
    }
    if (msg.includes('uq_classes_school_session_name')) {
      return 'A class with this name already exists in the selected academic session.';
    }
    if (msg.includes('uq_sections_class_name')) {
      return 'A section with this name already exists in the selected class.';
    }
    if (msg.includes('uq_academic_sessions_school_name')) {
      return 'An academic session with this name already exists.';
    }
    if (msg.includes('idx_academic_sessions_one_active')) {
      return 'Only one academic session can be active at a time.';
    }
    if (msg.includes('idx_teacher_assignments_unique_subject')) {
      return 'This teacher is already assigned to that subject in the selected section and session.';
    }
    if (msg.includes('idx_teacher_assignments_unique_class_teacher')) {
      return 'This teacher is already assigned as the class teacher for the selected section.';
    }
    if (msg.includes('idx_student_attendance_daily_unique')) {
      return 'Daily attendance for this student on the selected date already exists.';
    }
    if (msg.includes('idx_student_attendance_subject_unique')) {
      return 'Subject-wise attendance for this student, date, and subject already exists.';
    }
    if (msg.includes('uq_teacher_attendance_teacher_date')) {
      return 'Attendance for this teacher on the selected date already exists.';
    }
    if (msg.includes('uq_examinations_school_session_name')) {
      return 'An examination with this name already exists in the selected academic session.';
    }
    if (msg.includes('uq_exam_subjects_exam_class_subject')) {
      return 'This subject is already scheduled for the selected exam and class.';
    }
    if (msg.includes('uq_student_marks_exam_subject_student')) {
      return 'Marks for this student and exam subject already exist.';
    }
    if (msg.includes('uq_fee_structures_session_class_name')) {
      return 'A fee structure with this name already exists for the selected class and session.';
    }
    if (msg.includes('uq_fee_records_school_invoice_number')) {
      return 'A fee invoice with this invoice number already exists.';
    }
    if (msg.includes('uq_fee_payments_school_receipt_number')) {
      return 'A payment receipt with this receipt number already exists.';
    }
    if (msg.includes('uq_timetables_section_slot')) {
      return 'A timetable period is already scheduled for this class, section, day, and period number.';
    }
    if (msg.includes('idx_timetables_no_teacher_conflict')) {
      return 'This teacher is already assigned to another class at the same day and period.';
    }
    if (msg.includes('schools_code_key')) {
      return 'A school with this code already exists.';
    }
    return 'A duplicate record with the same unique value already exists.';
  }

  if (code === '23503') {
    if (msg.toLowerCase().includes('delete') || msg.toLowerCase().includes('referenced')) {
      return 'This record cannot be deleted because other records depend on it. Remove linked records first.';
    }
    return 'Referenced record was not found or is invalid. Please refresh and try again.';
  }

  if (code === '23514') {
    if (msg.includes('chk_academic_sessions_dates')) {
      return 'End date must be later than start date.';
    }
    if (msg.includes('chk_subjects_marks')) {
      return 'Passing marks must be between 0 and max marks (and max marks must be > 0).';
    }
    if (msg.includes('chk_sections_capacity')) {
      return 'Section capacity must be greater than 0.';
    }
    if (msg.includes('chk_classes_numeric_level')) {
      return 'Numeric level must be between -3 and 16.';
    }
    if (msg.includes('chk_teachers_experience_non_neg')) {
      return 'Experience years cannot be negative.';
    }
    if (msg.includes('chk_teacher_attendance_times')) {
      return 'Check-out time cannot be earlier than check-in time.';
    }
    if (msg.includes('chk_homework_dates')) {
      return 'Due date cannot be earlier than the assigned date.';
    }
    if (msg.includes('chk_homework_max_marks')) {
      return 'Max marks must be greater than 0.';
    }
    if (msg.includes('chk_homework_title_not_empty')) {
      return 'Homework title cannot be empty.';
    }
    if (msg.includes('chk_examinations_dates')) {
      return 'Exam end date cannot be earlier than start date.';
    }
    if (msg.includes('chk_exam_subjects_marks')) {
      return 'Passing marks must be between 0 and max marks (and max marks must be > 0).';
    }
    if (msg.includes('chk_exam_subjects_time')) {
      return 'Exam end time must be later than start time.';
    }
    if (msg.includes('chk_student_marks_non_neg')) {
      return 'Marks obtained cannot be negative.';
    }
    if (msg.includes('chk_student_marks_absent_logic')) {
      return 'Absent students cannot have marks entered.';
    }
    if (msg.includes('chk_fee_structures_amount') || msg.includes('chk_fee_structures_late_fee')) {
      return 'Fee amounts and late fees cannot be negative.';
    }
    if (msg.includes('chk_fee_structures_due_day')) {
      return 'Due day must be between 1 and 31.';
    }
    if (msg.includes('chk_fee_records_amounts')) {
      return 'Fee amounts, discounts, late fees, and payments cannot be negative.';
    }
    if (msg.includes('chk_fee_payments_amount')) {
      return 'Payment amount must be greater than 0.';
    }
    if (msg.includes('chk_timetables_period')) {
      return 'Period number must be greater than 0.';
    }
    if (msg.includes('chk_timetables_time')) {
      return 'End time must be later than start time.';
    }
    if (msg.includes('chk_notices_title_not_empty')) {
      return 'Notice title cannot be empty.';
    }
    if (msg.includes('chk_notices_class_target')) {
      return 'Please select a target class when notice audience is set to Class.';
    }
    if (msg.includes('chk_notices_expiry')) {
      return 'Expiry date/time cannot be earlier than publish date/time.';
    }
    if (msg.includes('chk_leave_dates')) {
      return 'Leave end date cannot be earlier than start date.';
    }
    if (msg.includes('chk_leave_reason_not_empty')) {
      return 'Please provide a reason for your leave application.';
    }
    if (msg.includes('chk_leave_single_entity')) {
      return 'A leave application cannot belong to both a student and a teacher.';
    }
    if (msg.includes('chk_schools_name_not_empty')) {
      return 'School name cannot be empty.';
    }
    if (msg.includes('chk_schools_code_not_empty')) {
      return 'School code cannot be empty.';
    }
    return msg || 'Input violates a database validation rule.';
  }

  if (code === '42501') {
    return 'Permission denied by database security policy (RLS). Only authorized admins can perform this action.';
  }

  if (msg) return msg;
  return fallback;
}

export function emptyToNull(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function fullName(firstName: string, lastName?: string | null): string {
  return [firstName, lastName].filter(Boolean).join(' ').trim();
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDateShort(dateStr: string | null | undefined, locale: 'en' | 'hi' = 'en'): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(locale === 'hi' ? 'hi-IN' : 'en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
